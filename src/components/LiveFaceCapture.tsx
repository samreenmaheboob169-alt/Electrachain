import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  Eye,
  ShieldCheck,
  RefreshCw,
  Upload,
  Search,
  FileCheck2
} from 'lucide-react';
import {
  analyzeFaceImageFile,
  analyzeLiveVideoFrame,
  captureVideoSnapshotBase64,
  FrameAnalysis
} from '../services/biometrics';
import { apiRequest, fetchAuthorizedBlobUrl } from '../services/api';

interface LiveFaceCaptureProps {
  mode: 'enroll' | 'verify';
  electionId?: string;
  onSuccess: (payload: {
    verificationId?: string;
    similarityScore?: number;
    votingAuthorizationToken?: string;
    otpDelivery?: {
      sent: boolean;
      channel: 'email';
      destinationMasked?: string;
      provider?: string;
      challengeId?: string;
      expiresAt?: number;
      message: string;
    };
  }) => void;
}

interface RetrievedReferenceInfo {
  epicNumber: string;
  isImage: boolean;
  label: string;
  source: 'voter_id_document' | 'enrolled_face_photo';
  previewBlobUrl: string | null;
  eligible: boolean;
  alreadyVoted: boolean;
  eligibilityReason: string | null;
}

export const LiveFaceCapture: React.FC<LiveFaceCaptureProps> = ({
  mode,
  electionId,
  onSuccess
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const captureInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const prevGrayRef = useRef<Float32Array | null>(null);
  const intervalRef = useRef<number | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  // Blink detection rolling baseline & anti-spoofing micro-motion tracking
  const baselineEyeRef = useRef<number[]>([]);
  const isEyeClosedRef = useRef<boolean>(false);
  const blinkCountRef = useRef<number>(0);
  const lastBlinkAtRef = useRef<number>(0);
  const motionSamplesRef = useRef<number[]>([]);
  const peakMotionRef = useRef<number>(0);
  const descriptorBufferRef = useRef<number[][]>([]);
  const latestDescriptorRef = useRef<number[]>([]);
  const latestSnapshotRef = useRef<string | null>(null);

  // Strict per-Voter-ID reference lookup state (used in verify mode)
  const [voterIdInput, setVoterIdInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [retrievedRef, setRetrievedRef] = useState<RetrievedReferenceInfo | null>(null);

  const [consentChecked, setConsentChecked] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [analysis, setAnalysis] = useState<FrameAnalysis | null>(null);
  const [blinkCount, setBlinkCount] = useState(0);
  const [motionScore, setMotionScore] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusType, setStatusType] = useState<'info' | 'success' | 'error' | 'warning'>('info');

  const revokePreviewBlob = () => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
  };

  const stopCamera = () => {
    if (intervalRef.current) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
      revokePreviewBlob();
    };
  }, []);

  // Bind live MediaStream reliably whenever cameraActive transitions to true
  useEffect(() => {
    if (cameraActive && streamRef.current && videoRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraActive]);

  const resetLivenessCounters = () => {
    baselineEyeRef.current = [];
    isEyeClosedRef.current = false;
    blinkCountRef.current = 0;
    lastBlinkAtRef.current = 0;
    motionSamplesRef.current = [];
    peakMotionRef.current = 0;
    descriptorBufferRef.current = [];
    latestDescriptorRef.current = [];
    latestSnapshotRef.current = null;
    setBlinkCount(0);
    setMotionScore(0);
  };

  const getAveragedDescriptor = (): number[] => {
    const samples = descriptorBufferRef.current;
    if (!samples.length) return latestDescriptorRef.current;
    const dim = samples[0].length;
    if (!dim) return latestDescriptorRef.current;
    const mean = new Array<number>(dim).fill(0);
    let validCount = 0;
    for (const vec of samples) {
      if (vec.length !== dim) continue;
      validCount++;
      for (let i = 0; i < dim; i++) {
        mean[i] += vec[i];
      }
    }
    if (!validCount) return latestDescriptorRef.current;
    for (let i = 0; i < dim; i++) mean[i] /= validCount;
    const norm = Math.sqrt(mean.reduce((acc, v) => acc + v * v, 0)) || 1;
    return mean.map(v => Number((v / norm).toFixed(5)));
  };

  const handleLookupVoterPhoto = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = voterIdInput.trim().toUpperCase();
    stopCamera();
    resetLivenessCounters();
    revokePreviewBlob();
    setRetrievedRef(null);
    setStatusMessage('');
    setCameraError('');

    if (!cleaned) {
      setLookupError('Voter photo not found');
      return;
    }

    setLookupLoading(true);
    setLookupError('');
    try {
      const { ok, data } = await apiRequest<any>('/api/biometric/reference-lookup', {
        method: 'POST',
        body: {
          voterId: cleaned,
          electionId
        }
      });

      if (!ok || !data?.found) {
        setLookupError('Voter photo not found');
        return;
      }

      let previewBlobUrl: string | null = null;
      if (data.isImage) {
        previewBlobUrl = await fetchAuthorizedBlobUrl(
          `/api/biometric/reference-photo?voterId=${encodeURIComponent(data.epicNumber)}`
        );
        if (!previewBlobUrl) {
          setLookupError('Voter photo not found');
          return;
        }
        blobUrlRef.current = previewBlobUrl;
      }

      setRetrievedRef({
        epicNumber: data.epicNumber,
        isImage: Boolean(data.isImage),
        label: data.label || 'Registered Voter Reference Photo',
        source: data.source,
        previewBlobUrl,
        eligible: data.eligible !== false,
        alreadyVoted: Boolean(data.alreadyVoted),
        eligibilityReason: data.eligibilityReason || null
      });
    } catch {
      setLookupError('Voter photo not found');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleStartCamera = async () => {
    if (mode === 'verify') {
      if (!retrievedRef) {
        setStatusType('error');
        setStatusMessage('Voter photo not found');
        return;
      }
      if (!retrievedRef.eligible || retrievedRef.alreadyVoted) {
        setStatusType('error');
        setStatusMessage(
          retrievedRef.eligibilityReason || 'You are not eligible or have already voted in this election.'
        );
        return;
      }
    }

    if (!consentChecked) {
      setStatusType('warning');
      setStatusMessage('Please confirm biometric processing consent before enabling your camera.');
      return;
    }
    setCameraError('');
    setStatusMessage('');
    if (capturedPhotoUrl) {
      URL.revokeObjectURL(capturedPhotoUrl);
      setCapturedPhotoUrl(null);
    }
    resetLivenessCounters();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        mode === 'verify'
          ? 'Live webcam streaming is unavailable in this browser. Please allow camera access and try again.'
          : 'Live camera streaming is unavailable in this browser. Use "Open Camera Photo / Selfie" below.'
      );
      return;
    }

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
    } catch (firstErr: any) {
      if (firstErr?.name === 'OverconstrainedError' || firstErr?.name === 'NotFoundError' || firstErr?.name === 'AbortError') {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch (secondErr: any) {
          const msg =
            secondErr?.name === 'NotAllowedError' || secondErr?.name === 'SecurityError'
              ? 'Live browser camera permission was blocked. Please allow camera access in your browser bar and retry.'
              : 'No working live camera stream detected. Please connect or enable your camera and retry.';
          setCameraError(msg);
          return;
        }
      } else {
        const msg =
          firstErr?.name === 'NotAllowedError' || firstErr?.name === 'SecurityError'
            ? 'Live browser camera permission was blocked. Please allow camera access in your browser bar and retry.'
            : 'No working live camera stream detected. Please connect or enable your camera and retry.';
        setCameraError(msg);
        return;
      }
    }

    if (!stream) return;
    streamRef.current = stream;
    setCameraActive(true);

    intervalRef.current = window.setInterval(async () => {
      if (!videoRef.current || !canvasRef.current) return;
      const result = await analyzeLiveVideoFrame(videoRef.current, canvasRef.current, prevGrayRef);
      setAnalysis(result);

      if (result.faceCount === 1 && result.lightingOk) {
        if (result.descriptor && result.descriptor.length >= 16) {
          latestDescriptorRef.current = result.descriptor;
          descriptorBufferRef.current.push(result.descriptor);
          if (descriptorBufferRef.current.length > 5) {
            descriptorBufferRef.current.shift();
          }
        }

        if (videoRef.current) {
          const snap = captureVideoSnapshotBase64(videoRef.current);
          if (snap) latestSnapshotRef.current = snap;
        }

        if (result.motionDelta > 0) {
          motionSamplesRef.current.push(result.motionDelta);
          if (motionSamplesRef.current.length > 24) motionSamplesRef.current.shift();
          const sortedMotion = [...motionSamplesRef.current].sort((a, b) => a - b);
          const p85 = sortedMotion[Math.min(sortedMotion.length - 1, Math.floor(sortedMotion.length * 0.85))] || 0;
          peakMotionRef.current = Math.max(peakMotionRef.current * 0.995, p85);
          setMotionScore(peakMotionRef.current);
        }

        const eyeVal = result.eyeOpennessMetric;
        if (eyeVal > 0) {
          baselineEyeRef.current.push(eyeVal);
          if (baselineEyeRef.current.length > 18) baselineEyeRef.current.shift();
          const sorted = [...baselineEyeRef.current].sort((a, b) => a - b);
          const highRef = sorted[Math.floor(sorted.length * 0.75)] || eyeVal;

          const now = Date.now();
          if (!isEyeClosedRef.current && baselineEyeRef.current.length >= 4 && eyeVal < highRef * 0.94) {
            isEyeClosedRef.current = true;
          } else if (isEyeClosedRef.current && eyeVal >= highRef * 0.96 && now - lastBlinkAtRef.current > 180) {
            isEyeClosedRef.current = false;
            lastBlinkAtRef.current = now;
            blinkCountRef.current += 1;
            setBlinkCount(blinkCountRef.current);
          }
        }
      }
    }, 220);
  };

  // Used only during initial dashboard enrollment (never during verification)
  const handleEnrollPhotoSelected = async (file: File | null) => {
    if (mode !== 'enroll' || !file) return;
    if (!consentChecked) {
      setStatusType('warning');
      setStatusMessage('Please confirm biometric processing consent before capturing your photo.');
      if (captureInputRef.current) captureInputRef.current.value = '';
      return;
    }

    stopCamera();
    setCameraError('');
    setStatusMessage('');
    resetLivenessCounters();

    const result = await analyzeFaceImageFile(file);
    if (capturedPhotoUrl) URL.revokeObjectURL(capturedPhotoUrl);
    setCapturedPhotoUrl(result.previewUrl);
    setAnalysis(result);

    if (result.descriptor && result.descriptor.length >= 16) {
      latestDescriptorRef.current = result.descriptor;
    }
    if (result.snapshotBase64) {
      latestSnapshotRef.current = result.snapshotBase64;
    }
    setMotionScore(0.04);
  };

  const handleRetryVerification = () => {
    setStatusMessage('');
    resetLivenessCounters();
    if (!cameraActive) {
      handleStartCamera();
    }
  };

  const handleSubmitCapture = async () => {
    if (!analysis || analysis.faceCount !== 1 || !analysis.lightingOk) {
      setStatusType('error');
      setStatusMessage(analysis?.guidance || 'Ensure exactly one well-lit face is centered in the frame.');
      return;
    }

    const submissionVector = getAveragedDescriptor();
    if (submissionVector.length < 16) {
      setStatusType('error');
      setStatusMessage('Face capture not ready yet. Keep looking straight at the camera for a moment.');
      return;
    }

    const freshVideoSnapshot =
      cameraActive && videoRef.current ? captureVideoSnapshotBase64(videoRef.current) : null;

    const liveSnapshotBase64 =
      freshVideoSnapshot ||
      latestSnapshotRef.current ||
      analysis.snapshotBase64 ||
      undefined;

    setSubmitting(true);
    setStatusMessage('');

    try {
      if (mode === 'enroll') {
        const { ok, data } = await apiRequest<any>('/api/biometric/enroll', {
          method: 'POST',
          body: {
            consentGiven: consentChecked,
            templateVector: submissionVector,
            liveSnapshotBase64,
            sourceType: capturedPhotoUrl ? 'camera_photo_enrollment' : 'live_enrollment'
          }
        });
        if (ok && data?.success) {
          stopCamera();
          setStatusType('success');
          setStatusMessage(data.message || 'Face reference enrolled securely.');
          onSuccess({});
        } else {
          setStatusType('error');
          setStatusMessage(data?.message || 'Face enrollment failed.');
        }
      } else {
        if (!retrievedRef) {
          setStatusType('error');
          setStatusMessage('Voter photo not found');
          return;
        }

        const { ok, data } = await apiRequest<any>('/api/biometric/verify', {
          method: 'POST',
          body: {
            electionId,
            voterId: retrievedRef.epicNumber,
            consentGiven: consentChecked,
            liveVector: submissionVector,
            liveSnapshotBase64,
            captureSource: 'live_stream',
            blinkCount: blinkCountRef.current,
            motionScore: Math.max(motionScore, peakMotionRef.current),
            faceCount: analysis.faceCount
          }
        });

        if (ok && data?.success) {
          stopCamera();
          setStatusType('success');
          setStatusMessage(
            data.reason || 'Face verified successfully. Enter the OTP sent to your registered email.'
          );
          onSuccess({
            verificationId: data.verificationId,
            similarityScore: data.similarityScore,
            votingAuthorizationToken: data.votingAuthorizationToken,
            otpDelivery: data.otpDelivery
          });
        } else {
          setStatusType('error');
          if (data?.outcome === 'photo_not_found') {
            setStatusMessage('Voter photo not found');
          } else if (data?.outcome === 'ineligible') {
            setStatusMessage(data?.reason || data?.message || 'Voter is not eligible or has already voted.');
          } else {
            setStatusMessage(
              data?.reason || data?.message || 'Face verification failed. Please try again'
            );
          }
        }
      }
    } catch {
      setStatusType('error');
      setStatusMessage('Face verification failed. Please try again');
    } finally {
      setSubmitting(false);
    }
  };

  const streamLivenessReady = blinkCount >= 2 && motionScore >= 0.0005;

  const readyToVerify =
    mode === 'enroll'
      ? Boolean(analysis && analysis.faceCount === 1 && analysis.lightingOk && latestDescriptorRef.current.length >= 16)
      : Boolean(
          retrievedRef &&
            retrievedRef.eligible &&
            !retrievedRef.alreadyVoted &&
            analysis &&
            analysis.faceCount === 1 &&
            analysis.lightingOk &&
            streamLivenessReady
        );

  const canOpenVerifyCamera =
    mode === 'enroll' || Boolean(retrievedRef && retrievedRef.eligible && !retrievedRef.alreadyVoted);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400 flex items-center justify-center">
            <Camera className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">
              {mode === 'enroll'
                ? 'Live Face Enrollment (Protected Biometric Reference)'
                : 'Voter ID Reference Lookup & Live Face Verification'}
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              {mode === 'enroll'
                ? 'Creates an off-chain protected facial feature reference (90-day retention, never stored on blockchain).'
                : 'Enter your Voter ID to retrieve your registered reference photo, then match it against your live camera capture.'}
            </p>
          </div>
        </div>

        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
          Off-Chain Only
        </span>
      </div>

      {/* Step 1 (Verify mode): Enter Voter ID & Retrieve Exact Registered Photo */}
      {mode === 'verify' && (
        <div className="space-y-3">
          <form onSubmit={handleLookupVoterPhoto} className="space-y-2">
            <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
              Step 1: Enter Your Voter ID (EPIC Number)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                placeholder="Enter your registered Voter ID (e.g., IND0010001)"
                value={voterIdInput}
                onChange={e => {
                  setVoterIdInput(e.target.value.toUpperCase());
                  if (lookupError) setLookupError('');
                }}
                className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-mono uppercase text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
              />
              <button
                type="submit"
                disabled={lookupLoading}
                className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{lookupLoading ? 'Checking Voter ID...' : 'Retrieve Voter Photo'}</span>
              </button>
            </div>
          </form>

          {lookupError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{lookupError}</span>
            </div>
          )}

          {retrievedRef && (
            <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-500/30 flex flex-wrap items-center gap-4">
              {retrievedRef.previewBlobUrl ? (
                <img
                  src={retrievedRef.previewBlobUrl}
                  alt={`Registered reference photo for ${retrievedRef.epicNumber}`}
                  className="w-20 h-20 rounded-xl object-cover border-2 border-blue-300 dark:border-blue-600 bg-white flex-shrink-0"
                />
              ) : (
                <div className="w-20 h-20 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center text-[10px] text-slate-600 dark:text-slate-300 flex-shrink-0">
                  <FileCheck2 className="w-5 h-5 text-blue-600 mb-1" />
                  <span>PDF ID</span>
                </div>
              )}
              <div className="space-y-1 min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                  <span>Reference Photo Retrieved for Voter ID: {retrievedRef.epicNumber}</span>
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {retrievedRef.label}. Live camera capture below will be compared strictly against this registered photo only.
                </p>
                {(!retrievedRef.eligible || retrievedRef.alreadyVoted) && (
                  <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                    {retrievedRef.eligibilityReason || 'Voter is not eligible or has already voted in this election.'}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Informed Consent Checkbox */}
      <label className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-500/20 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
        <input
          type="checkbox"
          checked={consentChecked}
          onChange={e => setConsentChecked(e.target.checked)}
          className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
        />
        <span>
          <strong>Biometric Processing Consent:</strong> I consent to live camera capture for identity verification. I understand that biometric templates and reference photos are kept private off-chain and never placed on the public blockchain.
        </span>
      </label>

      {/* File upload input allowed ONLY during initial Dashboard enrollment — never during voting verification */}
      {mode === 'enroll' && (
        <input
          ref={captureInputRef}
          type="file"
          accept="image/*"
          capture="user"
          onChange={e => handleEnrollPhotoSelected(e.target.files?.[0] || null)}
          className="hidden"
        />
      )}

      {/* Camera Feed Container */}
      <div className="relative rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 min-h-[250px] flex items-center justify-center">
        {cameraActive ? (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={() => videoRef.current?.play().catch(() => {})}
              className="w-full max-h-[320px] object-cover transform -scale-x-100"
            />
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div
                className={`w-44 h-56 rounded-full border-2 border-dashed transition-colors ${
                  analysis?.faceCount === 1 && analysis.lightingOk
                    ? 'border-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.4)]'
                    : 'border-amber-400'
                }`}
              />
            </div>

            <div className="absolute bottom-3 left-3 right-3 bg-slate-900/80 text-white rounded-xl px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 backdrop-blur-sm">
              <span className="font-medium">
                {analysis?.guidance || 'Analyzing live camera frame...'}
              </span>
              <div className="flex items-center gap-3 font-mono text-[10px]">
                <span className={analysis?.faceCount === 1 ? 'text-emerald-300' : 'text-amber-300'}>
                  Faces: {analysis?.faceCount ?? 0}
                </span>
                {mode === 'verify' && (
                  <span className={blinkCount >= 2 ? 'text-emerald-300 font-bold' : 'text-amber-300'}>
                    Blinks: {blinkCount}/2
                  </span>
                )}
                <span className={motionScore >= 0.0025 ? 'text-emerald-300 font-bold' : 'text-amber-300'}>
                  Motion: {(motionScore * 100).toFixed(2)}%
                </span>
              </div>
            </div>
          </>
        ) : mode === 'enroll' && capturedPhotoUrl ? (
          <div className="w-full p-4 flex flex-col items-center gap-3">
            <img
              src={capturedPhotoUrl}
              alt="Captured face reference"
              className="w-48 h-48 object-cover rounded-2xl border-2 border-emerald-500 shadow-md"
            />
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 text-center">
              {analysis?.guidance || 'Camera selfie captured and ready.'}
            </p>
          </div>
        ) : (
          <div className="text-center p-6 space-y-3">
            <CameraOff className="w-10 h-10 text-slate-400 mx-auto" />
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm">
              {mode === 'verify'
                ? retrievedRef
                  ? 'Check consent above, then enable your live camera to match your face against your registered Voter ID photo.'
                  : 'Enter your Voter ID above and retrieve your registered reference photo before starting the live camera.'
                : 'Check consent above, then open your live camera or take a quick selfie photo. Ensure good front lighting.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={!canOpenVerifyCamera}
                onClick={handleStartCamera}
                className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold text-xs inline-flex items-center gap-2 shadow-sm"
              >
                <Camera className="w-4 h-4" />
                <span>Enable Live Camera Verification</span>
              </button>
              {mode === 'enroll' && (
                <button
                  type="button"
                  onClick={() => {
                    if (!consentChecked) {
                      setStatusType('warning');
                      setStatusMessage('Please confirm biometric processing consent first.');
                      return;
                    }
                    captureInputRef.current?.click();
                  }}
                  className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs inline-flex items-center gap-2"
                >
                  <Upload className="w-4 h-4" />
                  <span>Open Camera Photo / Selfie</span>
                </button>
              )}
            </div>
          </div>
        )}
        <canvas ref={canvasRef} className="hidden" />
      </div>

      {/* Camera Error */}
      {cameraError && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-300 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{cameraError}</span>
          </div>
          {mode === 'enroll' && (
            <button
              type="button"
              onClick={() => captureInputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg bg-blue-700 text-white font-semibold text-[11px] flex-shrink-0"
            >
              Take Selfie Photo
            </button>
          )}
        </div>
      )}

      {/* Status Feedback */}
      {statusMessage && (
        <div
          className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
            statusType === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
              : statusType === 'warning'
                ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/30 text-amber-900 dark:text-amber-300'
                : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300'
          }`}
        >
          <div className="flex items-start gap-2 flex-1 min-w-[200px]">
            {statusType === 'success' ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            )}
            <span className="font-semibold">{statusMessage}</span>
          </div>
          {mode === 'verify' && statusType === 'error' && retrievedRef && (
            <button
              type="button"
              onClick={handleRetryVerification}
              className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-white font-semibold text-[11px] inline-flex items-center gap-1 flex-shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry Face Verification</span>
            </button>
          )}
        </div>
      )}

      {/* Controls when camera active or enroll photo captured */}
      {(cameraActive || (mode === 'enroll' && capturedPhotoUrl)) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {cameraActive ? (
              <button
                type="button"
                onClick={stopCamera}
                className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium"
              >
                Stop Camera
              </button>
            ) : mode === 'enroll' ? (
              <button
                type="button"
                onClick={() => captureInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium"
              >
                Retake Photo
              </button>
            ) : null}
            {cameraActive && (
              <button
                type="button"
                onClick={handleRetryVerification}
                className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Verification</span>
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={submitting || !readyToVerify}
            onClick={handleSubmitCapture}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold text-xs inline-flex items-center gap-2 shadow-sm"
          >
            {mode === 'verify' ? <Eye className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
            <span>
              {submitting
                ? 'Verifying Face...'
                : mode === 'enroll'
                  ? 'Save Protected Face Reference'
                  : !streamLivenessReady
                    ? `Blink Eyes Twice (${Math.min(blinkCount, 2)}/2)`
                    : 'Verify Face & Proceed to Voting'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
