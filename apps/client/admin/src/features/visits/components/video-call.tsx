import { Maximize, Mic, MicOff, Minimize, PhoneOff, Settings, Video, VideoOff } from 'lucide-react';
import type { IAgoraRTCClient, ICameraVideoTrack, IMicrophoneAudioTrack, IRemoteAudioTrack } from 'agora-rtc-sdk-ng';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getErrorMessage } from '@/lib/errors';
import type { CallSession } from '@/services/api';

type Device = { deviceId: string; label: string };
type Agora = typeof import('agora-rtc-sdk-ng').default;

// Names a device even before the browser has granted permission, when its label is still blank.
const named = (list: { deviceId: string; label: string }[], kind: string): Device[] =>
  list.map((d, i) => ({ deviceId: d.deviceId, label: d.label || `${kind} ${i + 1}` }));

// The call screen. The Agora SDK is loaded when the panel opens. The doctor picks the camera, microphone and speaker
// before joining, and can switch them during the call. Nothing secret reaches the browser; the token is per visit.
export function VideoCall({ getSession, onEnded }: { getSession: () => Promise<CallSession>; onEnded?: () => void }) {
  const [status, setStatus] = useState<'idle' | 'joining' | 'live' | 'ended'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [cameras, setCameras] = useState<Device[]>([]);
  const [microphones, setMicrophones] = useState<Device[]>([]);
  const [speakers, setSpeakers] = useState<Device[]>([]);
  const [cameraId, setCameraId] = useState('');
  const [micId, setMicId] = useState('');
  const [speakerId, setSpeakerId] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const agoraRef = useRef<Agora | null>(null);
  // Speaker choice applies per remote audio track, so the tracks are kept to move them when the choice changes.
  const remoteAudioRef = useRef<IRemoteAudioTrack[]>([]);
  const speakerRef = useRef('');
  const clientRef = useRef<IAgoraRTCClient | null>(null);
  const micRef = useRef<IMicrophoneAudioTrack | null>(null);
  const camRef = useRef<ICameraVideoTrack | null>(null);
  const localRef = useRef<HTMLDivElement>(null);
  const remoteRef = useRef<HTMLDivElement>(null);

  // Lists the devices on the page. Labels appear once the browser has permission, which the first join asks for.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const AgoraRTC = (await import('agora-rtc-sdk-ng')).default;
      agoraRef.current = AgoraRTC;
      const [cams, mics, spks] = await Promise.all([
        AgoraRTC.getCameras().catch(() => []),
        AgoraRTC.getMicrophones().catch(() => []),
        AgoraRTC.getPlaybackDevices().catch(() => []),
      ]);
      if (cancelled) return;
      const cam = named(cams, 'Camera');
      const mic = named(mics, 'Microphone');
      const spk = named(spks, 'Speaker');
      setCameras(cam);
      setMicrophones(mic);
      setSpeakers(spk);
      setCameraId((current) => current || cam[0]?.deviceId || '');
      setMicId((current) => current || mic[0]?.deviceId || '');
      setSpeakerId((current) => current || spk[0]?.deviceId || '');
      speakerRef.current = speakerRef.current || spk[0]?.deviceId || '';
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function join() {
    setError(null);
    setStatus('joining');
    try {
      const AgoraRTC = agoraRef.current ?? (await import('agora-rtc-sdk-ng')).default;
      agoraRef.current = AgoraRTC;
      const session = await getSession();
      const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
      clientRef.current = client;

      client.on('user-published', async (user, mediaType) => {
        await client.subscribe(user, mediaType);
        if (mediaType === 'video' && remoteRef.current) user.videoTrack?.play(remoteRef.current);
        if (mediaType === 'audio' && user.audioTrack) {
          remoteAudioRef.current.push(user.audioTrack);
          if (speakerRef.current) await user.audioTrack.setPlaybackDevice(speakerRef.current).catch(() => undefined);
          user.audioTrack.play();
        }
      });

      await client.join(session.appId, session.channel, session.token, session.uid);
      // The chosen devices. The first call also asks the browser for permission.
      const [mic, cam] = await Promise.all([
        AgoraRTC.createMicrophoneAudioTrack({ microphoneId: micId || undefined }),
        AgoraRTC.createCameraVideoTrack({ cameraId: cameraId || undefined }),
      ]);
      micRef.current = mic;
      camRef.current = cam;
      if (localRef.current) cam.play(localRef.current);
      await client.publish([mic, cam]);
      // Labels become available after permission, so refresh the lists now that the call has started.
      setCameras(named(await AgoraRTC.getCameras().catch(() => []), 'Camera'));
      setMicrophones(named(await AgoraRTC.getMicrophones().catch(() => []), 'Microphone'));
      setStatus('live');
    } catch (err) {
      setError(getErrorMessage(err));
      await leave(false);
    }
  }

  async function leave(notify = true) {
    micRef.current?.close();
    camRef.current?.close();
    micRef.current = null;
    camRef.current = null;
    await clientRef.current?.leave().catch(() => undefined);
    clientRef.current = null;
    setStatus('ended');
    if (notify) onEnded?.();
  }

  // Leaving the page ends the call, so the camera and microphone are released.
  useEffect(() => {
    return () => {
      micRef.current?.close();
      camRef.current?.close();
      clientRef.current?.leave().catch(() => undefined);
    };
  }, []);

  // Keeps the state in step with the browser, which also leaves full screen when the user presses Escape.
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === stageRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  async function toggleFullscreen() {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => undefined);
      return;
    }
    await stageRef.current?.requestFullscreen().catch((err) => setError(getErrorMessage(err)));
  }

  async function toggleMute() {
    await micRef.current?.setMuted(!muted);
    setMuted(!muted);
  }

  async function toggleCamera() {
    await camRef.current?.setEnabled(cameraOff);
    setCameraOff(!cameraOff);
  }

  // Switching a device during the call. The track moves to the new device without leaving the call.
  async function changeCamera(id: string) {
    setCameraId(id);
    if (camRef.current) await camRef.current.setDevice(id).catch((err) => setError(getErrorMessage(err)));
  }

  async function changeMic(id: string) {
    setMicId(id);
    if (micRef.current) await micRef.current.setDevice(id).catch((err) => setError(getErrorMessage(err)));
  }

  async function changeSpeaker(id: string) {
    setSpeakerId(id);
    speakerRef.current = id;
    await Promise.all(remoteAudioRef.current.map((track) => track.setPlaybackDevice(id))).catch((err) => setError(getErrorMessage(err)));
  }

  return (
    <div className="space-y-4">
      <div
        ref={stageRef}
        className={`relative overflow-hidden bg-slate-900 ${fullscreen ? 'h-screen w-screen' : 'aspect-video rounded-2xl'}`}
      >
        <div ref={remoteRef} className="absolute inset-0" />
        {status !== 'live' && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-300">
            {status === 'idle' && 'The patient will appear here once you join.'}
            {status === 'joining' && 'Joining the call...'}
            {status === 'ended' && 'The call has ended.'}
          </div>
        )}
        {/* The call controls sit on the video, so they stay within reach in full screen too. */}
        {status === 'live' && (
          <div className="absolute inset-x-0 bottom-4 z-10 flex flex-wrap items-center justify-center gap-2 px-4">
            <Button variant="secondary" onClick={toggleMute}>
              {muted ? <MicOff /> : <Mic />}
              {muted ? 'Unmute' : 'Mute'}
            </Button>
            <Button variant="secondary" onClick={toggleCamera}>
              {cameraOff ? <VideoOff /> : <Video />}
              {cameraOff ? 'Camera on' : 'Camera off'}
            </Button>
            <Button variant="secondary" onClick={toggleFullscreen}>
              {fullscreen ? <Minimize /> : <Maximize />}
              {fullscreen ? 'Exit full screen' : 'Full screen'}
            </Button>
            <Button variant="destructive" onClick={() => leave()}>
              <PhoneOff /> End call
            </Button>
          </div>
        )}
        <div
          ref={localRef}
          className="absolute bottom-20 right-3 aspect-video w-32 overflow-hidden rounded-lg bg-slate-800 ring-1 ring-white/20"
        />
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button variant="ghost" size="icon" aria-label="Call settings" title="Call settings" onClick={() => setSettingsOpen(true)}>
          <Settings />
        </Button>
        {status !== 'live' && (
          <Button onClick={join} disabled={status === 'joining'}>
            <Video /> {status === 'ended' ? 'Rejoin call' : 'Join video call'}
          </Button>
        )}
      </div>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Call settings</DialogTitle>
            <DialogDescription>Choose the camera, microphone and speaker. During a call, a change applies straight away.</DialogDescription>
          </DialogHeader>
          <DevicePicker
            cameras={cameras}
            microphones={microphones}
            speakers={speakers}
            cameraId={cameraId}
            micId={micId}
            speakerId={speakerId}
            onCamera={status === 'live' ? changeCamera : setCameraId}
            onMicrophone={status === 'live' ? changeMic : setMicId}
            onSpeaker={changeSpeaker}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

// The camera, microphone and speaker choices. Before the call they choose what joins; during it they switch.
function DevicePicker({
  cameras,
  microphones,
  speakers,
  cameraId,
  micId,
  speakerId,
  onCamera,
  onMicrophone,
  onSpeaker,
}: {
  cameras: Device[];
  microphones: Device[];
  speakers: Device[];
  cameraId: string;
  micId: string;
  speakerId: string;
  onCamera: (id: string) => void;
  onMicrophone: (id: string) => void;
  onSpeaker: (id: string) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <DeviceSelect label="Camera" devices={cameras} value={cameraId} onChange={onCamera} />
      <DeviceSelect label="Microphone" devices={microphones} value={micId} onChange={onMicrophone} />
      <DeviceSelect label="Speaker" devices={speakers} value={speakerId} onChange={onSpeaker} />
    </div>
  );
}

function DeviceSelect({
  label,
  devices,
  value,
  onChange,
}: {
  label: string;
  devices: Device[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Select value={value || undefined} onValueChange={onChange} disabled={devices.length === 0}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder={`No ${label.toLowerCase()} found`} />
        </SelectTrigger>
        <SelectContent>
          {devices.map((d) => (
            <SelectItem key={d.deviceId} value={d.deviceId}>
              {d.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
