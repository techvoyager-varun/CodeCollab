'use client';
import { useEffect, useRef, useState } from 'react';
import { useToast } from '@/contexts/ToastContext';

function stopTracks(stream) {
  stream?.getTracks().forEach(track => track.stop());
}

// Attach signaling listeners only after the user grants microphone access.
// Keep media resources together so permission prompts and late signals cannot
// restart a call that has already ended.
function createCall(socket, microphone, { setCount, setRemote, setSharing, toast }) {
  const peers = new Map();
  let display = null;
  let closed = false;

  function send(targetSocketId, signal) {
    if (!closed && socket.connected) socket.emit('webrtc-signal', { targetSocketId, signal });
  }

  function clearRemote(socketId) {
    setRemote(current => current?.socketId === socketId ? null : current);
  }

  function closePeer({ socketId }) {
    const peer = peers.get(socketId);
    if (!peer) return;
    peer.pc.close();
    peer.audio.pause();
    peer.audio.srcObject = null;
    peers.delete(socketId);
    if (!closed) {
      clearRemote(socketId);
      setCount(peers.size + 1);
    }
  }

  function addPeer({ socketId, username }) {
    if (closed || peers.has(socketId)) return;
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }],
    });
    const peer = { pc, audio: new Audio(), pending: [], makingOffer: false, ignoreOffer: false };
    peers.set(socketId, peer);
    setCount(peers.size + 1);

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) send(socketId, { candidate });
    };
    pc.ontrack = ({ track, streams }) => {
      if (closed || !peers.has(socketId)) return;
      const stream = streams[0] || new MediaStream([track]);
      if (track.kind === 'audio') {
        peer.audio.srcObject = stream;
        peer.audio.play().catch(() => {
          if (!closed) toast.error('Allow audio playback to hear the call.');
        });
      } else {
        setRemote({ socketId, username, stream });
        track.onended = () => clearRemote(socketId);
      }
    };
    pc.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        send(socketId, { sdp: pc.localDescription });
      } catch {
        if (!closed && peers.has(socketId)) toast.error('Could not negotiate a call with ' + username + '.');
      } finally {
        peer.makingOffer = false;
      }
    };

    pc.addTrack(microphone.getAudioTracks()[0], microphone);
    if (display) peer.video = pc.addTrack(display.getVideoTracks()[0], display);
  }

  async function handleSignal({ senderSocketId, signal }) {
    const peer = peers.get(senderSocketId);
    if (!peer || closed) return;
    const { pc } = peer;
    try {
      if (signal.type === 'screen-share-stop') {
        clearRemote(senderSocketId);
      } else if (signal.sdp) {
        // If both peers offer together, exactly one yields to the other.
        const collision = signal.sdp.type === 'offer' && (peer.makingOffer || pc.signalingState !== 'stable');
        peer.ignoreOffer = collision && socket.id > senderSocketId;
        if (peer.ignoreOffer) return;
        await pc.setRemoteDescription(signal.sdp);
        if (signal.sdp.type === 'offer') {
          await pc.setLocalDescription();
          send(senderSocketId, { sdp: pc.localDescription });
        }
        for (const candidate of peer.pending.splice(0)) await pc.addIceCandidate(candidate);
      } else if (signal.candidate && !peer.ignoreOffer) {
        if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate);
        else if (peer.pending.length < 100) peer.pending.push(signal.candidate);
      }
    } catch {
      if (!closed && peers.has(senderSocketId)) toast.error('A voice connection failed. Leave and rejoin to retry.');
    }
  }

  function stopSharing() {
    if (!display) return;
    stopTracks(display);
    display = null;
    for (const peer of peers.values()) {
      if (peer.video) peer.pc.removeTrack(peer.video);
      peer.video = null;
    }
    send('all', { type: 'screen-share-stop' });
    setSharing(false);
  }

  const events = {
    'webrtc-voice-peers': list => list.forEach(addPeer),
    'webrtc-peer-joined': addPeer,
    'webrtc-peer-left': closePeer,
    'webrtc-signal': handleSignal,
  };
  for (const [name, handler] of Object.entries(events)) socket.on(name, handler);
  socket.emit('webrtc-join-voice');

  return {
    toggleMute() {
      const track = microphone.getAudioTracks()[0];
      track.enabled = !track.enabled;
      return !track.enabled;
    },
    async share() {
      if (display) return stopSharing();
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      if (closed || display) return stopTracks(stream);
      display = stream;
      const track = display.getVideoTracks()[0];
      track.onended = stopSharing;
      for (const peer of peers.values()) peer.video = peer.pc.addTrack(track, display);
      send('all', { type: 'screen-share-start' });
      setSharing(true);
    },
    close() {
      if (closed) return;
      closed = true;
      for (const [name, handler] of Object.entries(events)) socket.off(name, handler);
      if (socket.connected) socket.emit('webrtc-leave-voice');
      for (const socketId of peers.keys()) closePeer({ socketId });
      stopTracks(display);
      stopTracks(microphone);
    },
  };
}

export default function VoiceManager({ socket }) {
  const toast = useToast();
  const call = useRef(null);
  const attempt = useRef(0);
  const video = useRef(null);
  const [pending, setPending] = useState(false);
  const [count, setCount] = useState(0);
  const [muted, setMuted] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [remote, setRemote] = useState(null);

  useEffect(() => () => {
    attempt.current++;
    call.current?.close();
    call.current = null;
  }, [socket]);

  useEffect(() => {
    if (video.current) video.current.srcObject = remote?.stream ?? null;
  }, [remote]);

  async function join() {
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
      toast.error('Voice calls require a supported browser on HTTPS or localhost.');
      return;
    }
    const request = ++attempt.current;
    setPending(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (request !== attempt.current || !socket.connected) return stopTracks(stream);
      call.current = createCall(socket, stream, { setCount, setRemote, setSharing, toast });
      setCount(1);
    } catch {
      toast.error('Allow microphone access to join the voice call.');
    } finally {
      if (request === attempt.current) setPending(false);
    }
  }

  function leave() {
    call.current?.close();
    call.current = null;
    setCount(0);
    setRemote(null);
    setMuted(false);
    setSharing(false);
    setPending(false);
  }

  async function share() {
    const active = call.current;
    setPending(true);
    try {
      await active.share();
    } catch (error) {
      if (error.name !== 'NotAllowedError') toast.error('Screen sharing is unavailable in this browser.');
    } finally {
      if (active === call.current) setPending(false);
    }
  }

  const button = 'rounded-sm border border-brand-border px-2 py-1 text-xs hover:bg-brand-surface2 disabled:opacity-50';
  return (
    <section className="shrink-0 p-2 space-y-2 border-t border-brand-border bg-brand-surface1">
      {!count ? (
        <button className={button + ' w-full'} onClick={join} disabled={pending || !socket?.connected}>
          {pending ? 'Connecting…' : 'Join voice call'}
        </button>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-brand-text2">In call · {count}</span>
            <button className={button + ' text-brand-error'} onClick={leave}>Leave call</button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={button} aria-pressed={muted} onClick={() => setMuted(call.current.toggleMute())}>
              {muted ? 'Unmute' : 'Mute'}
            </button>
            <button className={button} disabled={pending} onClick={share}>
              {sharing ? 'Stop sharing' : 'Share screen'}
            </button>
          </div>
          {remote && (
            <figure>
              <video ref={video} autoPlay playsInline muted controls className="w-full aspect-video bg-black" />
              <figcaption className="text-xs truncate">{remote.username} is sharing</figcaption>
            </figure>
          )}
        </>
      )}
    </section>
  );
}
