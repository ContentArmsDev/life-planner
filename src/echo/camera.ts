/** Opens the camera, takes one picture and closes it again. `preview` shows what it sees meanwhile. */
export async function takePicture(preview: (stream: MediaStream | null) => void): Promise<string> {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } });
  try {
    preview(stream);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    // The first moments are often dark while the camera gets used to the light.
    await new Promise((r) => setTimeout(r, 1500));
    const scale = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
    video.srcObject = null;
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    stream.getTracks().forEach((t) => t.stop());
    preview(null);
  }
}
