import React, { useEffect, useState } from 'react';
import {
  LogIn,
  ShieldCheck,
  Mail,
  AlertCircle,
  ShieldAlert,
  Clock,
  Eye,
  EyeOff,
  UserCheck,
  KeyRound,
  CheckCircle2,
  Phone
} from 'lucide-react';
import { ElectraChainStore } from '../services/store';
import { apiRequest } from '../services/api';
import { Voter, SupportedLanguage } from '../types';

interface VoterLoginProps {
  setCurrentTab: (tab: string) => void;
  currentUser: Voter | null;
  language: SupportedLanguage;
}

type AuthMode = 'password' | 'otp' | 'forgot';

export const VoterLogin: React.FC<VoterLoginProps> = ({ setCurrentTab }) => {
  const [mode, setMode] = useState<AuthMode>('password');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // OTP Login & Forgot Password shared state
  const [otpChannel, setOtpChannel] = useState<'email' | 'sms'>('email');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [maskedDest, setMaskedDest] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const providerStatus = ElectraChainStore.getProviderStatus();

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown(prev => (prev > 1 ? prev - 1 : 0)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMessage('');
    setSuccessMessage('');
    setAttemptsRemaining(null);
    setChallengeId(null);
    setOtpCode('');
    setMaskedDest('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const routeAfterLogin = (user: Voter) => {
    if (['admin', 'verification_officer', 'system_admin'].includes(user.role)) {
      setCurrentTab('admin');
    } else {
      setCurrentTab('dashboard');
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    setAttemptsRemaining(null);

    if (!identifier.trim() || !password) {
      setErrorMessage('Please enter both your Voter ID/Email and password.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await ElectraChainStore.loginAsync(identifier.trim(), password);
      if (res.success && res.user) {
        routeAfterLogin(res.user);
      } else {
        setErrorMessage(res.message);
        if (res.attemptsRemaining !== undefined) {
          setAttemptsRemaining(res.attemptsRemaining);
        }
      }
    } catch {
      setErrorMessage('Authentication server unavailable. Please retry.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendOtp = async (endpoint: '/api/auth/login/otp/send' | '/api/auth/password/forgot/send') => {
    setErrorMessage('');
    setSuccessMessage('');
    if (!identifier.trim()) {
      setErrorMessage('Enter your registered Voter ID / EPIC or Email address first.');
      return;
    }
    setIsLoading(true);
    try {
      const { ok, data } = await apiRequest<any>(endpoint, {
        method: 'POST',
        body: { identifier: identifier.trim(), channel: otpChannel }
      });
      if (ok && data?.success) {
        setChallengeId(data.challengeId);
        setMaskedDest(data.destinationMasked || '');
        setOtpCode('');
        setCooldown(data.cooldownSeconds || 30);
        setSuccessMessage(data.message);
      } else {
        setErrorMessage(data?.message || 'Unable to send OTP.');
        if (typeof data?.cooldownRemainingSec === 'number' && data.cooldownRemainingSec > 0) {
          setCooldown(data.cooldownRemainingSec);
        }
      }
    } catch {
      setErrorMessage('Network error contacting authentication server.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtpLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    if (!challengeId || otpCode.length !== 6) {
      setErrorMessage('Enter the 6-digit OTP sent to your registered contact.');
      return;
    }
    setIsLoading(true);
    try {
      const { ok, data } = await apiRequest<any>('/api/auth/login/otp/verify', {
        method: 'POST',
        body: { challengeId, otp: otpCode.trim() }
      });
      if (ok && data?.success && data.token && data.user) {
        ElectraChainStore.setCurrentUser(data.user, data.token);
        await ElectraChainStore.hydrateFromServer();
        routeAfterLogin(data.user);
      } else {
        setErrorMessage(data?.message || 'Invalid or expired OTP.');
      }
    } catch {
      setErrorMessage('Network error verifying OTP.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    if (!challengeId || otpCode.length !== 6) {
      setErrorMessage('Enter the 6-digit verification code sent to your registered contact.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMessage('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('New password and confirmation do not match.');
      return;
    }
    setIsLoading(true);
    try {
      const { ok, data } = await apiRequest<any>('/api/auth/password/forgot/reset', {
        method: 'POST',
        body: { challengeId, otp: otpCode.trim(), newPassword }
      });
      if (ok && data?.success) {
        setChallengeId(null);
        setOtpCode('');
        setNewPassword('');
        setConfirmPassword('');
        setMode('password');
        setPassword('');
        setSuccessMessage(data.message || 'Password updated. Sign in with your new password.');
      } else {
        setErrorMessage(data?.message || 'Password reset failed.');
      }
    } catch {
      setErrorMessage('Network error resetting password.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-10 px-4 sm:px-6 space-y-6">
      {/* Header */}
      <div className="text-center space-y-2">
        <div className="inline-flex p-3 rounded-2xl bg-blue-50 dark:bg-blue-600/10 border border-blue-200 dark:border-blue-500/20 text-blue-700 dark:text-blue-400">
          {mode === 'password' ? <LogIn className="w-8 h-8" /> : <KeyRound className="w-8 h-8" />}
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          Secure Voter &amp; Admin Portal
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Sign in with your password, use a single-use OTP, or reset a forgotten password securely.
        </p>
      </div>

      {/* Login Card */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm dark:shadow-xl space-y-4">
        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-[11px]">
          {([
            { id: 'password', label: 'Password' },
            { id: 'otp', label: 'OTP Login' },
            { id: 'forgot', label: 'Forgot Pass' }
          ] as const).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => switchMode(tab.id)}
              className={`py-1.5 rounded-lg font-semibold transition-colors ${
                mode === tab.id
                  ? 'bg-blue-700 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {errorMessage && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-800 dark:text-rose-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
            <div>
              <span>{errorMessage}</span>
              {attemptsRemaining !== null && attemptsRemaining > 0 && (
                <p className="font-semibold text-amber-800 dark:text-amber-300 mt-1">
                  Warning: Only {attemptsRemaining} attempt(s) remaining before automatic server lockout.
                </p>
              )}
            </div>
          </div>
        )}

        {successMessage && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-xs flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Shared Identifier Input */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Voter ID / EPIC or Email Address
          </label>
          <div className="relative">
            <input
              type="text"
              placeholder="e.g. IND7849102, ADMIN-OFFICER-01 or email"
              value={identifier}
              onChange={e => setIdentifier(e.target.value)}
              className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
            />
            <Mail className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5" />
          </div>
        </div>

        {/* MODE 1: Password Login */}
        {mode === 'password' && (
          <form onSubmit={handlePasswordLogin} className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter account password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 absolute right-3 top-2.5"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
              <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>Persistent rate limiting (Max 3 failed attempts before 5m lockout)</span>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-600 hover:to-indigo-600 disabled:opacity-60 text-white font-semibold text-xs tracking-wide shadow-md shadow-blue-700/20 flex items-center justify-center gap-2 transition-all"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{isLoading ? 'Verifying Credentials...' : 'Authenticate Securely'}</span>
            </button>
          </form>
        )}

        {/* MODE 2: Passwordless OTP Login */}
        {mode === 'otp' && (
          <form onSubmit={handleVerifyOtpLogin} className="space-y-4">
            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setOtpChannel('email')}
                className={`flex-1 py-2 px-3 rounded-xl border font-semibold flex items-center justify-center gap-1.5 ${
                  otpChannel === 'email'
                    ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-400 text-blue-800 dark:text-blue-200'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Email OTP</span>
              </button>
              <button
                type="button"
                onClick={() => setOtpChannel('sms')}
                className={`flex-1 py-2 px-3 rounded-xl border font-semibold flex items-center justify-center gap-1.5 ${
                  otpChannel === 'sms'
                    ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-400 text-blue-800 dark:text-blue-200'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Mobile SMS</span>
              </button>
            </div>

            <button
              type="button"
              disabled={isLoading || cooldown > 0}
              onClick={() => handleSendOtp('/api/auth/login/otp/send')}
              className="w-full py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white font-semibold text-xs"
            >
              {isLoading
                ? 'Sending OTP...'
                : cooldown > 0
                  ? `Resend OTP in ${cooldown}s`
                  : challengeId
                    ? 'Resend Login OTP'
                    : `Send 6-Digit ${otpChannel === 'email' ? 'Email' : 'SMS'} OTP`}
            </button>

            {challengeId && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    Enter 6-Digit Code {maskedDest && `(sent to ${maskedDest})`}
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={otpCode}
                    onChange={e => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-mono tracking-widest text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isLoading || otpCode.length !== 6}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs"
                >
                  {isLoading ? 'Verifying...' : 'Verify OTP & Sign In'}
                </button>
              </>
            )}
          </form>
        )}

        {/* MODE 3: Forgot Password Reset via OTP */}
        {mode === 'forgot' && (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setOtpChannel('email')}
                className={`flex-1 py-2 px-3 rounded-xl border font-semibold flex items-center justify-center gap-1.5 ${
                  otpChannel === 'email'
                    ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-400 text-blue-800 dark:text-blue-200'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Reset via Email</span>
              </button>
              <button
                type="button"
                onClick={() => setOtpChannel('sms')}
                className={`flex-1 py-2 px-3 rounded-xl border font-semibold flex items-center justify-center gap-1.5 ${
                  otpChannel === 'sms'
                    ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-400 text-blue-800 dark:text-blue-200'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Reset via SMS</span>
              </button>
            </div>

            <button
              type="button"
              disabled={isLoading || cooldown > 0}
              onClick={() => handleSendOtp('/api/auth/password/forgot/send')}
              className="w-full py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white font-semibold text-xs"
            >
              {isLoading
                ? 'Sending Reset Code...'
                : cooldown > 0
                  ? `Resend Code in ${cooldown}s`
                  : challengeId
                    ? 'Resend Reset OTP'
                    : 'Send Password Reset OTP'}
            </button>

            {challengeId && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    6-Digit Reset Code {maskedDest && `(sent to ${maskedDest})`}
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={otpCode}
                    onChange={e => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-mono tracking-widest text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                  />
                </div>
                <input
                  type="password"
                  placeholder="New password (min. 8 characters)"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                />
                <input
                  type="password"
                  placeholder="Confirm new password"
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                />
                <button
                  type="submit"
                  disabled={isLoading || otpCode.length !== 6 || newPassword.length < 8}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs"
                >
                  {isLoading ? 'Updating Password...' : 'Verify OTP & Update Password'}
                </button>
              </>
            )}
          </form>
        )}

        {/* Register Prompt */}
        <div className="text-center pt-2 border-t border-slate-100 dark:border-slate-800">
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Not registered on electoral roll?{' '}
            <button
              type="button"
              onClick={() => setCurrentTab('register')}
              className="text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 hover:underline font-medium"
            >
              Register as Voter
            </button>
          </p>
        </div>
      </div>

      {/* Verification Officer / Election Authority Login Info */}
      <div className="bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-500/30 rounded-xl p-4 text-[11px] text-blue-950 dark:text-blue-200 space-y-2 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-blue-900 dark:text-blue-100">
            <UserCheck className="w-4 h-4 text-blue-700 dark:text-blue-400 flex-shrink-0" />
            <span>Verification Officer / Election Authority Login</span>
          </div>
          <button
            type="button"
            onClick={() => setIdentifier('ADMIN-OFFICER-01')}
            className="px-2.5 py-1 rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-semibold text-[10px] flex-shrink-0"
          >
            Fill Officer ID
          </button>
        </div>
        <p className="text-blue-800 dark:text-blue-300">
          All manual face verification requests, offline email/mobile checks, and flagged ID reviews are routed to{' '}
          <strong>Chief Election Commissioner Dr. K. Raman</strong> under{' '}
          <strong>Admin Portal → Face Reviews / ID Docs</strong>.
        </p>
        <div className="font-mono text-[10px] bg-white/70 dark:bg-slate-900/70 border border-blue-200 dark:border-blue-500/20 rounded-lg px-2.5 py-1.5 space-y-0.5">
          <div>Officer Login ID: <strong>ADMIN-OFFICER-01</strong></div>
          {!providerStatus.adminPasscodeConfigured && (
            <div>First-run Officer setup available in portal</div>
          )}
        </div>
      </div>

      {/* Security Shield Banner */}
      <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-[11px] text-slate-600 dark:text-slate-400 flex items-start gap-2.5 shadow-sm">
        <ShieldAlert className="w-4 h-4 text-blue-700 dark:text-blue-400 flex-shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-900 dark:text-slate-200">Cybersecurity Safeguard: </span>
          Passwords are verified server-side with salted scrypt hashing, locks and rate limits persist across server restarts in SQLite, and password resets revoke all prior active sessions.
        </div>
      </div>
    </div>
  );
};
