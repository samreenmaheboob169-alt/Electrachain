import React, { useState, useRef } from 'react';
import {
  UserPlus,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Lock,
  Mail,
  Phone,
  Calendar,
  MapPin,
  CreditCard,
  ArrowRight,
  Upload,
  FileText,
  ScanLine,
  RefreshCw,
  Trash2,
  Users
} from 'lucide-react';
import { ElectraChainStore } from '../services/store';
import { apiRequest } from '../services/api';
import { scanVoterIdCard, ScannedVoterCard, MAX_VOTER_ID_FILE_BYTES } from '../services/cardOcr';
import { Gender, Voter, SupportedLanguage } from '../types';

interface VoterRegistrationProps {
  setCurrentTab: (tab: string) => void;
  language: SupportedLanguage;
}

const VALID_EPIC_REGEX = /^([A-Z]{2,3}\d{7,8}|[A-Z]{2}\/\d{2}\/\d{3}\/\d{6,7})$/;

export const VoterRegistration: React.FC<VoterRegistrationProps> = ({ setCurrentTab }) => {
  const constituencies = ElectraChainStore.getConstituencies();
  const defaultConstituency = constituencies[0];

  const [formData, setFormData] = useState({
    fullName: '',
    epicNumber: '',
    dob: '',
    gender: 'Prefer not to say' as Gender,
    email: '',
    mobile: '',
    state: defaultConstituency?.state || 'Karnataka',
    district: defaultConstituency?.district || 'Bengaluru North',
    constituencyId: defaultConstituency?.id || 'const-north-09',
    constituency: defaultConstituency?.name || 'Bengaluru North (Lok Sabha)',
    password: '',
    confirmPassword: '',
    indianCitizenConfirmed: false,
    consentGiven: false
  });

  // Voter ID Document + Real Tesseract.js OCR state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docPreviewUrl, setDocPreviewUrl] = useState<string | null>(null);
  const [ocrStatus, setOcrStatus] = useState<'idle' | 'running' | 'completed' | 'not_run'>('idle');
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [ocrText, setOcrText] = useState<string>('');
  const [ocrEpic, setOcrEpic] = useState<string>('');
  const [ocrName, setOcrName] = useState<string>('');
  const [scannedCard, setScannedCard] = useState<ScannedVoterCard | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [rejectedFileSizeLabel, setRejectedFileSizeLabel] = useState<string | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<{
    success: boolean;
    message: string;
    voter?: Voter;
    docUploadSummary?: string;
    discrepancies?: string[];
  } | null>(null);

  const calculateAge = (dobString: string): number => {
    if (!dobString) return 0;
    const birth = new Date(dobString);
    if (Number.isNaN(birth.getTime())) return 0;
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    return age;
  };

  const currentAge = calculateAge(formData.dob);

  const handleConstituencyChange = (constituencyId: string) => {
    const found = constituencies.find(c => c.id === constituencyId);
    if (found) {
      setFormData(prev => ({
        ...prev,
        constituencyId: found.id,
        constituency: found.name,
        state: found.state,
        district: found.district
      }));
    }
  };

  const applyScannedFields = (scanned: ScannedVoterCard, overwriteExisting = false) => {
    setFormData(prev => {
      const next = { ...prev };
      if (scanned.epicNumber && (overwriteExisting || !prev.epicNumber.trim())) {
        next.epicNumber = scanned.epicNumber;
      }
      if (scanned.fullName && (overwriteExisting || !prev.fullName.trim())) {
        next.fullName = scanned.fullName;
      }
      if (scanned.dob && (overwriteExisting || !prev.dob)) {
        next.dob = scanned.dob;
      }
      if (scanned.gender && (overwriteExisting || prev.gender === 'Prefer not to say')) {
        next.gender = scanned.gender;
      }
      if (scanned.state && (overwriteExisting || prev.state === defaultConstituency?.state)) {
        next.state = scanned.state;
      }
      if (scanned.district && (overwriteExisting || prev.district === defaultConstituency?.district)) {
        next.district = scanned.district;
      }
      if (scanned.constituency || scanned.district || scanned.state) {
        const lowerConst = (scanned.constituency || '').toLowerCase();
        const lowerDist = (scanned.district || '').toLowerCase();
        const lowerState = (scanned.state || '').toLowerCase();
        const match =
          (lowerConst &&
            constituencies.find(
              c => c.name.toLowerCase().includes(lowerConst) || lowerConst.includes(c.name.toLowerCase())
            )) ||
          (lowerDist &&
            constituencies.find(
              c => c.district.toLowerCase() === lowerDist || c.name.toLowerCase().includes(lowerDist)
            )) ||
          (lowerState && constituencies.find(c => c.state.toLowerCase() === lowerState));

        if (match) {
          next.constituencyId = match.id;
          next.constituency = match.name;
          next.state = scanned.state || match.state;
          next.district = scanned.district || match.district;
        }
      }
      return next;
    });
    setErrors(prev => {
      const next = { ...prev };
      if (scanned.epicNumber) delete next.epicNumber;
      if (scanned.fullName) delete next.fullName;
      if (scanned.dob) delete next.dob;
      if (scanned.state) delete next.state;
      if (scanned.district) delete next.district;
      return next;
    });
  };

  const runClientOcr = async (file: File, previewUrl: string | null): Promise<File | null> => {
    setOcrStatus('running');
    setOcrProgress(15);
    setOcrError(null);

    const scanned = await scanVoterIdCard(file, pct => setOcrProgress(pct));
    if (scanned.rejected) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setDocFile(null);
      setDocPreviewUrl(null);
      setScannedCard(null);
      setOcrStatus('idle');
      setOcrProgress(0);
      setOcrText('');
      setOcrEpic('');
      setOcrName('');
      const rejectionText =
        scanned.errorMessage || 'Uploaded file was rejected. Please upload a clear Voter ID card (max 5 MB).';
      setOcrError(rejectionText);
      setRejectedFileSizeLabel(
        scanned.errorCode === 'FILE_TOO_LARGE' ? null : `${(file.size / (1000 * 1000)).toFixed(2)} MB`
      );
      setErrors(prev => ({ ...prev, document: rejectionText }));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return null;
    }

    setRejectedFileSizeLabel(null);

    setScannedCard(scanned);
    setOcrText(scanned.readableSummary);
    setOcrEpic(scanned.epicNumber);
    setOcrName(scanned.fullName);
    setOcrStatus('completed');
    setOcrProgress(100);
    // Automatically fill registration fields (Full Name, EPIC No, DOB, Gender, Location) from scanned Voter ID
    applyScannedFields(scanned, true);
    return scanned.normalizedFile;
  };

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;

    if (file.size > MAX_VOTER_ID_FILE_BYTES) {
      if (docPreviewUrl) URL.revokeObjectURL(docPreviewUrl);
      setDocFile(null);
      setDocPreviewUrl(null);
      setScannedCard(null);
      setOcrStatus('idle');
      setRejectedFileSizeLabel(null);
      setOcrError('Maximum file size exceeded (limit 5 MB)');
      setErrors(prev => ({ ...prev, document: 'Maximum file size exceeded (limit 5 MB)' }));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setRejectedFileSizeLabel(null);
    const isImage = file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|bmp|heic|heif|jfif)$/i.test(file.name);
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isImage && !isPdf) {
      setErrors(prev => ({ ...prev, document: 'Please select a Voter ID card image (JPG, PNG, WEBP) or PDF.' }));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (docPreviewUrl) URL.revokeObjectURL(docPreviewUrl);
    const preview = isImage ? URL.createObjectURL(file) : null;

    setErrors(prev => {
      const next = { ...prev };
      delete next.document;
      return next;
    });
    setDocFile(file);
    setDocPreviewUrl(preview);

    const normalizedFile = await runClientOcr(file, preview);
    if (normalizedFile) {
      setDocFile(normalizedFile);
    }
  };

  const handleRemoveFile = () => {
    if (docPreviewUrl) URL.revokeObjectURL(docPreviewUrl);
    setDocFile(null);
    setDocPreviewUrl(null);
    setOcrStatus('idle');
    setOcrProgress(0);
    setOcrText('');
    setOcrEpic('');
    setOcrName('');
    setScannedCard(null);
    setOcrError(null);
    setRejectedFileSizeLabel(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.fullName.trim() || formData.fullName.trim().length < 3) {
      newErrors.fullName = 'Full legal name must be at least 3 characters.';
    }

    const rawEpic = formData.epicNumber.trim().toUpperCase();
    const cleanEpic = rawEpic.includes('/') ? rawEpic.replace(/\s+/g, '') : rawEpic.replace(/[\s-]+/g, '');
    if (!cleanEpic) {
      newErrors.epicNumber = 'Voter ID / EPIC number is required.';
    } else if (!VALID_EPIC_REGEX.test(cleanEpic)) {
      newErrors.epicNumber =
        'Enter 3 letters + 7 digits (e.g., MHN4829102, DLH1940281, IND7849102) or legacy format XX/00/000/000000.';
    }

    if (!formData.dob) {
      newErrors.dob = 'Date of birth is required.';
    } else if (currentAge < 18) {
      newErrors.dob = 'Only citizens of India aged 18 years or older are eligible to register and vote.';
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!formData.email.trim() || !emailRegex.test(formData.email.trim())) {
      newErrors.email = 'Valid email address is required.';
    }

    if (!formData.mobile.trim() || formData.mobile.replace(/\D/g, '').length < 10) {
      newErrors.mobile = 'Valid 10-digit mobile number is required.';
    }

    if (!formData.state.trim()) {
      newErrors.state = 'State is required.';
    }

    if (!formData.district.trim()) {
      newErrors.district = 'District is required.';
    }

    if (!formData.password || formData.password.length < 6) {
      newErrors.password = 'Password must be at least 6 characters.';
    }

    if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match.';
    }

    if (!formData.indianCitizenConfirmed) {
      newErrors.indianCitizenConfirmed = 'You must confirm that you are a citizen of India (18+ years) eligible to vote.';
    }

    if (!formData.consentGiven) {
      newErrors.consentGiven = 'You must provide informed consent for identity verification and document review.';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    try {
      const { ok, status, data } = await apiRequest<any>('/api/auth/register', {
        method: 'POST',
        body: {
          fullName: formData.fullName.trim(),
          epicNumber: formData.epicNumber.trim().toUpperCase(),
          dob: formData.dob,
          gender: formData.gender,
          email: formData.email.trim(),
          mobile: formData.mobile.trim(),
          state: formData.state.trim(),
          district: formData.district.trim(),
          constituencyId: formData.constituencyId,
          constituency: formData.constituency,
          password: formData.password,
          indianCitizenConfirmed: formData.indianCitizenConfirmed,
          consentGiven: formData.consentGiven
        }
      });

      if (!ok || !data?.success) {
        setResult({
          success: false,
          message:
            data?.message ||
            (status ? `Registration failed (HTTP ${status}). Please refresh and try again.` : 'Registration failed. Please check your inputs.')
        });
        return;
      }

      // Establish in-memory Bearer token session immediately
      let finalVoter: Voter = data.voter;
      ElectraChainStore.setCurrentUser(finalVoter, data.token || null);

      let docUploadSummary: string | undefined;
      let discrepancies: string[] = [];

      // If voter attached a Voter ID document, upload it immediately to private server storage
      if (docFile) {
        const formPayload = new FormData();
        formPayload.append('document', docFile);
        formPayload.append('ocrStatus', ocrStatus === 'idle' ? 'not_run' : ocrStatus);
        formPayload.append('ocrExtractedText', ocrText);
        formPayload.append('ocrExtractedEpic', ocrEpic);
        if (ocrName) formPayload.append('ocrExtractedName', ocrName);

        const uploadRes = await apiRequest<any>('/api/documents/upload', {
          method: 'POST',
          body: formPayload,
          isFormData: true
        });

        if (uploadRes.ok && uploadRes.data?.success) {
          docUploadSummary = uploadRes.data.message;
          discrepancies = uploadRes.data.document?.discrepancies || [];
          if (uploadRes.data.voter) {
            finalVoter = uploadRes.data.voter;
            ElectraChainStore.setCurrentUser(finalVoter);
          }
        } else {
          docUploadSummary = uploadRes.data?.message || 'Document upload could not be completed. You can retry from your dashboard.';
        }
      }

      await ElectraChainStore.hydrateFromServer();

      setResult({
        success: true,
        message: data.message,
        voter: finalVoter,
        docUploadSummary,
        discrepancies
      });
    } catch {
      setResult({
        success: false,
        message: 'Network error while submitting registration. Please ensure the ElectraChain server is running.'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Quick evaluation helpers removed — voters register with genuine credentials or uploaded Voter ID card

  return (
    <div className="max-w-3xl mx-auto py-8 px-4 sm:px-6">
      {/* Header */}
      <div className="text-center space-y-3 mb-8">
        <div className="inline-flex p-3 rounded-2xl bg-blue-50 dark:bg-blue-600/10 border border-blue-200 dark:border-blue-500/20 text-blue-700 dark:text-blue-400">
          <UserPlus className="w-8 h-8" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
          Indian Citizen Voter Registration
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
          Exclusively for Citizens of India (18+ years) with a valid Indian Voter ID / EPIC to vote across Presidential, Lok Sabha, Rajya Sabha, Vidhan Sabha, Vidhan Parishad &amp; Panchayat elections.
        </p>

        {/* Honest Electoral Roll & Security Policy Notice */}
        <div className="inline-block p-3 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 text-blue-950 dark:text-blue-200 text-xs text-left max-w-xl">
          <span className="font-bold">Indian Electoral Roll Policy:</span> Only Indian citizens aged 18+ with a valid Voter ID / EPIC are marked{' '}
          <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">VERIFIED</span> on the roll. Official election candidates across all tiers are already loaded—complete mobile/email OTP &amp; live face enrollment to cast your vote.
        </div>
      </div>

      {/* Quick Upload Voter ID Card Banner (Auto-Fills Form) */}
      <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-3.5 mb-6 flex flex-wrap items-center justify-between gap-3 text-xs shadow-sm">
        <div className="flex items-center gap-2.5 text-emerald-950 dark:text-emerald-200">
          <ScanLine className="w-4 h-4 text-emerald-700 dark:text-emerald-400 flex-shrink-0" />
          <div>
            <span className="font-bold">Have your Voter ID Card ready?</span>{' '}
            <span className="text-emerald-800 dark:text-emerald-300">
              Upload your card directly to automatically fill your EPIC number, name, DOB &amp; details.
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={ocrStatus === 'running'}
          className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white font-semibold flex items-center gap-1.5 transition-colors"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{docFile ? 'Change Voter ID Card' : 'Upload Voter ID Card'}</span>
        </button>
      </div>

      {errors.document && (
        <div className="mb-6 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0" />
          <span className="font-semibold">{errors.document}</span>
        </div>
      )}

      {/* Registration Form */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm dark:shadow-xl">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {/* Full Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Full Legal Name *
              </label>
              <input
                type="text"
                placeholder="e.g. Vikramaditya Roy"
                value={formData.fullName}
                onChange={e => setFormData({ ...formData, fullName: e.target.value })}
                className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
              />
              {errors.fullName && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.fullName}</p>}
            </div>

            {/* Voter ID / EPIC */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                <span>Voter ID / EPIC Number *</span>
                <span className="text-[10px] text-slate-500 font-mono">e.g. MHN4829102 / IND...</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  placeholder="e.g. MHN4829102 or DLH1940281"
                  value={formData.epicNumber}
                  onChange={e => setFormData({ ...formData, epicNumber: e.target.value.toUpperCase() })}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 font-mono uppercase focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
                />
                <CreditCard className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5" />
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Accepts standard 3-letter + 7-digit prefixes (not limited to IND) & legacy XX/00/000/000000 format.
              </p>
              {errors.epicNumber && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.epicNumber}</p>}
            </div>

            {/* Date of Birth */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                <span>Date of Birth *</span>
                {formData.dob && (
                  <span className={`text-[11px] font-mono font-semibold ${currentAge >= 18 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    Age: {currentAge} yrs ({currentAge >= 18 ? '18+ Adult' : 'Underage'})
                  </span>
                )}
              </label>
              <div className="relative">
                <input
                  type="date"
                  value={formData.dob}
                  onChange={e => setFormData({ ...formData, dob: e.target.value })}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
                />
                <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5 pointer-events-none" />
              </div>
              {errors.dob && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.dob}</p>}
            </div>

            {/* Gender (Inclusive, Never Restricts Eligibility) */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                <span>Gender *</span>
                <span className="text-[10px] text-slate-500">Demographic only</span>
              </label>
              <div className="relative">
                <select
                  value={formData.gender}
                  onChange={e => setFormData({ ...formData, gender: e.target.value as Gender })}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
                <Users className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5 pointer-events-none" />
              </div>
            </div>

            {/* Electoral Constituency */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Electoral Constituency *
              </label>
              <div className="relative">
                <select
                  value={formData.constituencyId}
                  onChange={e => handleConstituencyChange(e.target.value)}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
                >
                  {constituencies.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.officialCode}) — {c.district}, {c.state}
                    </option>
                  ))}
                </select>
                <MapPin className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5 pointer-events-none" />
              </div>
            </div>

            {/* State */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                State / Union Territory *
              </label>
              <input
                type="text"
                value={formData.state}
                onChange={e => setFormData({ ...formData, state: e.target.value })}
                className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
              />
              {errors.state && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.state}</p>}
            </div>

            {/* District */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                District *
              </label>
              <input
                type="text"
                value={formData.district}
                onChange={e => setFormData({ ...formData, district: e.target.value })}
                className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
              />
              {errors.district && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.district}</p>}
            </div>

            {/* Email Address */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address *
              </label>
              <div className="relative">
                <input
                  type="email"
                  placeholder="voter@example.com"
                  value={formData.email}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
                />
                <Mail className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5" />
              </div>
              {errors.email && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.email}</p>}
            </div>

            {/* Mobile Number */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Mobile Number *
              </label>
              <div className="relative">
                <input
                  type="tel"
                  placeholder="+91 98765 43210"
                  value={formData.mobile}
                  onChange={e => setFormData({ ...formData, mobile: e.target.value })}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
                />
                <Phone className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5" />
              </div>
              {errors.mobile && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.mobile}</p>}
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Secure Account Password *
              </label>
              <div className="relative">
                <input
                  type="password"
                  placeholder="Min 6 characters"
                  value={formData.password}
                  onChange={e => setFormData({ ...formData, password: e.target.value })}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
                />
                <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5" />
              </div>
              {errors.password && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.password}</p>}
            </div>

            {/* Confirm Password */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Confirm Password *
              </label>
              <div className="relative">
                <input
                  type="password"
                  placeholder="Re-enter password"
                  value={formData.confirmPassword}
                  onChange={e => setFormData({ ...formData, confirmPassword: e.target.value })}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
                />
                <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5" />
              </div>
              {errors.confirmPassword && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.confirmPassword}</p>}
            </div>
          </div>

          {/* Voter ID Document Upload & Real OCR Inspection */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ScanLine className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Voter ID Document Upload & OCR Extraction (Private Off-Chain Storage)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Upload JPG, JPEG, PNG, or PDF (max 5 MB). Stored off-chain with access controls — never placed on the public blockchain.
                  </p>
                </div>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.pdf,image/*,application/pdf"
              onChange={async e => {
                const inputEl = e.currentTarget;
                const picked = inputEl.files?.[0] || null;
                await handleFileSelected(picked);
                inputEl.value = '';
              }}
              className="hidden"
            />

            {!docFile ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-5 px-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 bg-white dark:bg-slate-900 flex flex-col items-center justify-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 transition-colors"
              >
                <Upload className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <span className="font-semibold">Click to Upload Voter ID Card (JPG / PNG / WEBP / PDF)</span>
                <span className="text-[11px] text-slate-400">Your Voter ID card is scanned directly and accepted into private storage</span>
              </button>
            ) : (
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {docPreviewUrl ? (
                      <img
                        src={docPreviewUrl}
                        alt="Uploaded Voter ID preview"
                        className="w-16 h-12 object-cover rounded-lg border border-slate-200 dark:border-slate-700 flex-shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-blue-50 dark:bg-blue-500/10 flex items-center justify-center text-blue-700 dark:text-blue-400 flex-shrink-0">
                        <FileText className="w-6 h-6" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{docFile.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {(docFile.size / 1024).toFixed(1)} KB • {docFile.type || 'document'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Replace</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveFile}
                      className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/20"
                      title="Remove document"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Scan Progress */}
                {ocrStatus === 'running' && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-blue-700 dark:text-blue-400 font-medium">
                      <span>Reading Voter ID card details...</span>
                      <span className="font-mono">{ocrProgress}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-blue-600 transition-all" style={{ width: `${ocrProgress}%` }} />
                    </div>
                  </div>
                )}

                {ocrStatus === 'completed' && (
                  <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-[11px] space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {ocrEpic ? `Voter ID Card Accepted — EPIC: ${ocrEpic}` : 'Voter ID Card Attached & Accepted'}
                      </span>
                      {scannedCard && (scannedCard.epicNumber || scannedCard.fullName || scannedCard.dob) && (
                        <button
                          type="button"
                          onClick={() => applyScannedFields(scannedCard, true)}
                          className="px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white font-semibold text-[10px]"
                        >
                          Fill Form from Card
                        </button>
                      )}
                    </div>
                    {ocrText && (
                      <p className="text-emerald-900/80 dark:text-emerald-200/80 text-[11px]">
                        {ocrText}
                      </p>
                    )}
                    {ocrEpic &&
                      formData.epicNumber.trim() &&
                      ocrEpic !== formData.epicNumber.trim().toUpperCase().replace(/[\s-]+/g, '') && (
                        <p className="text-amber-800 dark:text-amber-300 font-medium">
                          Note: Entered Voter ID ({formData.epicNumber.toUpperCase()}) differs from card ({ocrEpic}). Click &quot;Fill Form from Card&quot; to update it automatically.
                        </p>
                      )}
                  </div>
                )}

                {ocrError && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">{ocrError}</p>
                )}
              </div>
            )}

            {errors.document && (
              <div className="space-y-1">
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{errors.document}</span>
                </div>
                {rejectedFileSizeLabel && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 px-1">
                    Uploaded file size detected by browser: {rejectedFileSizeLabel} (within the 5 MB limit)
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Indian Citizenship & Informed Consent Checkboxes */}
          <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-500/30 space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={formData.indianCitizenConfirmed}
                onChange={e => setFormData({ ...formData, indianCitizenConfirmed: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>
                <strong>Citizen of India Eligibility Declaration *:</strong> I solemnly declare that I am a Citizen of India aged 18 years or older, hold a valid Indian EPIC Voter ID, and am not disqualified from voting in Indian elections.
              </span>
            </label>
            {errors.indianCitizenConfirmed && (
              <p className="text-[11px] text-rose-600 dark:text-rose-400">{errors.indianCitizenConfirmed}</p>
            )}

            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700 dark:text-slate-300 pt-2 border-t border-blue-200/70 dark:border-blue-500/20">
              <input
                type="checkbox"
                checked={formData.consentGiven}
                onChange={e => setFormData({ ...formData, consentGiven: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>
                <strong>Informed Identity & Privacy Consent *:</strong> I consent to ElectraChain processing my demographic profile, uploaded Voter ID document (stored privately off-chain with 90-day retention), and live face verification for voter eligibility checks. I understand that my personal details and ballot choice are never published on the blockchain.
              </span>
            </label>
            {errors.consentGiven && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1.5">{errors.consentGiven}</p>}
          </div>

          {/* Submit Button */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Already enrolled?{' '}
              <button
                type="button"
                onClick={() => setCurrentTab('login')}
                className="text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 hover:underline font-medium"
              >
                Log In to Voter Portal
              </button>
            </p>

            <button
              type="submit"
              disabled={isSubmitting || ocrStatus === 'running'}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-600 hover:to-indigo-600 disabled:opacity-60 text-white font-semibold text-xs tracking-wide shadow-md shadow-blue-700/20 flex items-center justify-center gap-2 transition-all"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{isSubmitting ? 'Submitting to Secure Server...' : 'Submit Voter Registration'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Result Modal */}
      {result && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              {result.success ? (
                <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
              ) : (
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400 flex items-center justify-center">
                  <AlertCircle className="w-6 h-6" />
                </div>
              )}
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base">
                  {result.success ? 'Registration Recorded' : 'Registration Failed'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  EPIC: {formData.epicNumber.toUpperCase() || 'N/A'}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              {result.message}
            </p>

            {result.docUploadSummary && (
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 text-xs text-blue-900 dark:text-blue-200 space-y-1">
                <p className="font-semibold">Voter ID Document Status:</p>
                <p>{result.docUploadSummary}</p>
                {result.discrepancies && result.discrepancies.length > 0 && (
                  <ul className="list-disc pl-4 text-amber-800 dark:text-amber-300 space-y-0.5 pt-1">
                    {result.discrepancies.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {result.voter && (
              <div className="bg-slate-50 dark:bg-slate-950/60 rounded-xl p-3 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5 font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Verification Status:</span>
                  <span
                    className={`font-bold uppercase ${
                      result.voter.verificationStatus === 'verified'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : result.voter.verificationStatus === 'ineligible'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {result.voter.verificationStatus}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Gender:</span>
                  <span className="text-slate-900 dark:text-slate-200">{result.voter.gender || 'Prefer not to say'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Constituency:</span>
                  <span className="text-slate-900 dark:text-slate-200 truncate max-w-[180px]">{result.voter.constituency}</span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResult(null)}
                className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium"
              >
                Close
              </button>
              {result.success && (
                <button
                  type="button"
                  onClick={() => setCurrentTab('dashboard')}
                  className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <span>Verify Mobile, Email & Face in Dashboard</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
