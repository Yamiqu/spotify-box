require('dotenv').config()

const { stringify } = require('querystring')
const fetch = require('node-fetch')

const {
  SPOTIFY_CLIENT_ID: clientId,
  SPOTIFY_CLIENT_SECRET: clientSecret,
  SPOTIFY_REFRESH_TOKEN: refreshToken,
} = process.env

// Never print response bodies, error descriptions, track data, or credentials.
const safeCodes = new Set([
  'invalid_request', 'invalid_client', 'invalid_grant', 'unauthorized_client',
  'unsupported_grant_type', 'invalid_scope', 'access_denied',
])

function failure(stage, status, code) {
  const safeStatus = Number.isInteger(status) && status >= 100 && status <= 599 ? status : 'n/a'
  return new Error('Spotify ' + stage + ': HTTP ' + safeStatus + '; code=' + code)
}

async function requestJson(stage, url, options) {
  let response
  try {
    response = await fetch(url, { ...options, timeout: 15000, redirect: 'error' })
  } catch (_) {
    throw failure(stage, null, 'request_failed')
  }

  if (!response.ok) {
    let code = 'http_error'
    try {
      const payload = await response.json()
      if (payload && safeCodes.has(payload.error)) code = payload.error
    } catch (_) {}
    throw failure(stage, response.status, code)
  }

  try {
    return { data: await response.json(), status: response.status }
  } catch (_) {
    throw failure(stage, response.status, 'invalid_json')
  }
}

exports.getTopTracks = async function getTopTracks() {
  if (!clientId || !clientSecret || !refreshToken) {
    throw failure('token_refresh', null, 'missing_configuration')
  }

  const basic = Buffer.from(clientId + ':' + clientSecret).toString('base64')
  const token = await requestJson('token_refresh', 'https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + basic,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: stringify({ grant_type: 'refresh_token', refresh_token: refreshToken }),
  })

  if (!token.data || typeof token.data.access_token !== 'string' || !token.data.access_token.trim()) {
    throw failure('token_refresh', token.status, 'missing_access_token')
  }

  const tracks = await requestJson(
    'top_tracks',
    'https://api.spotify.com/v1/me/top/tracks?time_range=short_term',
    { headers: { Authorization: 'Bearer ' + token.data.access_token } },
  )
  if (!tracks.data || !Array.isArray(tracks.data.items)) {
    throw failure('top_tracks', tracks.status, 'invalid_items')
  }
  return tracks.data
}
