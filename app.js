// CONFIGURAÇÃO DO SPOTIFY (Substitua pelo seu Client ID)
const CLIENT_ID = '1f64da1783cb4b729fb8c09c5cb4c3d8';
const REDIRECT_URI = window.location.origin + window.location.pathname;
const SCOPES = 'user-modify-playback-state user-read-playback-state';

// Elementos do DOM
const authSection = document.getElementById('auth-section');
const playerSection = document.getElementById('player-section');
const loginBtn = document.getElementById('login-btn');
const toggleVoiceBtn = document.getElementById('toggle-voice-btn');
const micIndicator = document.getElementById('mic-indicator');
const statusText = document.getElementById('status-text');
const lastCommandText = document.getElementById('last-command');
const trackNameEl = document.getElementById('track-name');
const artistNameEl = document.getElementById('artist-name');
const albumArtEl = document.getElementById('album-art');

let accessToken = null;
let isListening = false;
let currentVolume = 50; // Volume inicial estimado

// ==========================================
// 1. AUTENTICAÇÃO SPOTIFY (PKCE Flow)
// ==========================================
function generateRandomString(length) {
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const values = crypto.getRandomValues(new Uint8Array(length));
    return values.reduce((acc, x) => acc + possible[x % possible.length], "");
}

async function sha256(plain) {
    const encoder = new TextEncoder();
    const data = encoder.encode(plain);
    return window.crypto.subtle.digest('SHA-256', data);
}

function base64encode(input) {
    return btoa(String.fromCharCode(...new Uint8Array(input)))
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');
}

loginBtn.addEventListener('click', async () => {
    const codeVerifier = generateRandomString(64);
    const hashed = await sha256(codeVerifier);
    const codeChallenge = base64encode(hashed);

    window.localStorage.setItem('code_verifier', codeVerifier);

    const authUrl = new URL("https://accounts.spotify.com/authorize");
    authUrl.search = new URLSearchParams({
        response_type: 'code',
        client_id: CLIENT_ID,
        scope: SCOPES,
        code_challenge_method: 'S256',
        code_challenge: codeChallenge,
        redirect_uri: REDIRECT_URI,
    }).toString();

    window.location.href = authUrl.toString();
});

async function getToken(code) {
    const codeVerifier = localStorage.getItem('code_verifier');
    const response = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id: CLIENT_ID,
            grant_type: 'authorization_code',
            code: code,
            redirect_uri: REDIRECT_URI,
            code_verifier: codeVerifier,
        }),
    });

    const data = await response.json();
    if (data.access_token) {
        accessToken = data.access_token;
        window.history.replaceState({}, document.title, REDIRECT_URI);
        initApp();
    }
}

// ==========================================
// 2. CONTROLE DA API DO SPOTIFY
// ==========================================
async function spotifyCommand(endpoint, method = 'POST') {
    if (!accessToken) return;
    try {
        await fetch(`https://api.spotify.com/v1/me/player/${endpoint}`, {
            method: method,
            headers: { 'Authorization': `Bearer ${accessToken}` }
        });
        setTimeout(fetchCurrentTrack, 500);
    } catch (err) {
        console.error('Erro na API do Spotify:', err);
    }
}

async function fetchCurrentTrack() {
    if (!accessToken) return;
    try {
        const res = await fetch('https://api.spotify.com/v1/me/player/currently-playing', {
            headers: { 'Authorization': `Bearer ${accessToken}` }
        });
        if (res.status === 200) {
            const data = await res.json();
            if (data && data.item) {
                trackNameEl.textContent = data.item.name;
                artistNameEl.textContent = data.item.artists.map(a => a.name).join(', ');
                albumArtEl.src = data.item.album.images[0]?.url || '';
            }
        }
    } catch (err) {
        console.error('Erro ao buscar música atual:', err);
    }
}

// ==========================================
// 3. RECONHECIMENTO DE VOZ (Web Speech API)
// ==========================================
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.lang = 'pt-BR';
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
        const lastResultIndex = event.results.length - 1;
        const transcript = event.results[lastResultIndex][0].transcript.trim().toLowerCase();
        lastCommandText.textContent = `Último comando: "${transcript}"`;

        if (transcript.includes('próxima') || transcript.includes('próximo') || transcript.includes('pular')) {
            spotifyCommand('next', 'POST');
        } else if (transcript.includes('anterior') || transcript.includes('voltar')) {
            spotifyCommand('previous', 'POST');
        } else if (transcript.includes('pausar') || transcript.includes('parar') || transcript.includes('pausa')) {
            spotifyCommand('pause', 'PUT');
        } else if (transcript.includes('tocar') || transcript.includes('continuar')) {
            spotifyCommand('play', 'PUT');
        } else if (transcript.includes('aumentar')) {
            currentVolume = Math.min(100, currentVolume + 10);
            spotifyCommand(`volume?volume_percent=${currentVolume}`, 'PUT');
        } else if (transcript.includes('baixar') || transcript.includes('diminuir')) {
            currentVolume = Math.max(0, currentVolume - 10);
            spotifyCommand(`volume?volume_percent=${currentVolume}`, 'PUT');
        }
    };

    recognition.onend = () => {
        if (isListening) {
            recognition.start();
        }
    };

    recognition.onerror = (event) => {
        console.error('Erro no reconhecimento de voz:', event.error);
    };
} else {
    alert('Seu navegador não suporta a Web Speech API.');
}

toggleVoiceBtn.addEventListener('click', () => {
    if (!recognition) return;

    if (!isListening) {
        isListening = true;
        recognition.start();
        micIndicator.classList.replace('off', 'on');
        statusText.textContent = 'Ouvindo comandos...';
        toggleVoiceBtn.textContent = 'Desativar Comando de Voz';
        toggleVoiceBtn.classList.add('active');
    } else {
        isListening = false;
        recognition.stop();
        micIndicator.classList.replace('on', 'off');
        statusText.textContent = 'Microfone desligado';
        toggleVoiceBtn.textContent = 'Ativar Comando de Voz';
        toggleVoiceBtn.classList.remove('active');
    }
});

// ==========================================
// INICIALIZAÇÃO
// ==========================================
function initApp() {
    authSection.classList.add('hidden');
    playerSection.classList.remove('hidden');
    fetchCurrentTrack();
    setInterval(fetchCurrentTrack, 5000);
}

window.addEventListener('DOMContentLoaded', () => {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    if (code) {
        getToken(code);
    }
});