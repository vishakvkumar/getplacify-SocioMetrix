import { html } from './html.js';

// Accepts any usual YouTube address or a bare video ID, and returns the ID or ''.
export function youtubeId(v) {
  const s = String(v || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s), h = u.hostname.replace(/^(www|m)\./, '');
    const id = h === 'youtu.be' ? u.pathname.slice(1).split('/')[0]
      : ['youtube.com', 'youtube-nocookie.com'].includes(h) ? u.searchParams.get('v') || (u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)/) || [])[1] : '';
    return /^[\w-]{11}$/.test(id || '') ? id : '';
  } catch { return ''; }
}
export const protectedReady = () => !!process.env.VDOCIPHER_SECRET;

const frame = (src, title, allow) => html`<div class="video"><iframe src="${src}" title="${title}" allow="${allow}" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
// Nothing may be placed on top of the YouTube player, so the student's name appears only on protected videos.
export const youtube = (id, title) => frame(`https://www.youtube-nocookie.com/embed/${id}?rel=0`, title, 'accelerometer; encrypted-media; gyroscope; picture-in-picture');

// Asks VdoCipher for a pass that works for 5 minutes and prints the student's name on the video.
export async function protectedVideo(id, title, user) {
  if (!protectedReady()) return html`<p class="flash bad">This video is not available yet.</p>`;
  try {
    const mark = [{ type: 'rtext', text: `${user.name} ${user.phone}`, alpha: '0.45', color: '0xFFFFFF', size: '15', interval: '6000' }];
    const r = await fetch(`https://dev.vdocipher.com/api/videos/${encodeURIComponent(id)}/otp`, {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Apisecret ${process.env.VDOCIPHER_SECRET}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 300, annotate: JSON.stringify(mark) }),
    });
    if (!r.ok) throw new Error(`VdoCipher answered ${r.status}`);
    const { otp, playbackInfo } = await r.json();
    return frame(`https://player.vdocipher.com/v2/?otp=${encodeURIComponent(otp)}&playbackInfo=${encodeURIComponent(playbackInfo)}`, title, 'encrypted-media');
  } catch (e) {
    console.error('Protected video:', e.message);
    return html`<p class="flash bad">The video could not be loaded. Refresh the page to try again.</p>`;
  }
}
