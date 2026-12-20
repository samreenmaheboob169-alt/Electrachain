import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { VoterRegistration } from './components/VoterRegistration';
import { VoterVerification } from './components/VoterVerification';
import { VoterLogin } from './components/VoterLogin';
import { ElectionDashboard } from './components/ElectionDashboard';
import { CandidateProfiles } from './components/CandidateProfiles';
import { VotingBooth } from './components/VotingBooth';
import { BlockchainExplorer } from './components/BlockchainExplorer';
import { ReceiptVerifier } from './components/ReceiptVerifier';
import { AdminDashboard } from './components/AdminDashboard';
import { ElectionResults } from './components/ElectionResults';
import { LiveChartsView } from './components/LiveChartsView';
import { SecurityAudit } from './components/SecurityAudit';
import { AboutHelp } from './components/AboutHelp';
import { SharedPhoneBar } from './components/SharedPhoneBar';
import { CitizenGuideModal } from './components/CitizenGuideModal';
import { VoiceAssistantBanner } from './components/VoiceAssistantBanner';
import { CandidateHistoryPerformance } from './components/CandidateHistoryPerformance';
import { ElectraChainStore } from './services/store';
import { Voter, SupportedLanguage } from './types';

export default function App() {
  const [currentTab, setCurrentTab] = useState<string>('home');
  const [currentUser, setCurrentUser] = useState<Voter | null>(ElectraChainStore.getCurrentUser());
  const [language, setLanguage] = useState<SupportedLanguage>(ElectraChainStore.getLanguage());
  const [theme, setTheme] = useState<'dark' | 'light'>(ElectraChainStore.getTheme());
  const [, setStoreTick] = useState(0);
  const [isCitizenGuideOpen, setIsCitizenGuideOpen] = useState(false);
  const [selectedCandidateToVote, setSelectedCandidateToVote] = useState<{
    candidateId?: string;
    electionId?: string;
  }>({});
  const [selectedHistoryCandidateId, setSelectedHistoryCandidateId] = useState<string>('');
  const [initialReceiptCode, setInitialReceiptCode] = useState<string>('');

  // Hydrate state from real Express + SQLite backend & support QR receipt verification links
  useEffect(() => {
    ElectraChainStore.hydrateFromServer();

    try {
      const params = new URLSearchParams(window.location.search);
      const receiptParam = params.get('verifyReceipt');
      if (receiptParam && receiptParam.trim()) {
        setInitialReceiptCode(receiptParam.trim());
        setCurrentTab('verify-receipt');
      }
    } catch {
      // ignore URL parsing errors
    }

    const unsubscribe = ElectraChainStore.subscribe(() => {
      setCurrentUser(ElectraChainStore.getCurrentUser());
      setLanguage(ElectraChainStore.getLanguage());
      setTheme(ElectraChainStore.getTheme());
      setStoreTick(t => t + 1);
    });
    return unsubscribe;
  }, []);

  // Sync html .dark class with theme state
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const handleSelectCandidateToVote = (candidateId: string, electionId: string) => {
    setSelectedCandidateToVote({ candidateId, electionId });
    setCurrentTab('vote');
  };

  const handleViewCandidateHistory = (candidateId: string) => {
    setSelectedHistoryCandidateId(candidateId);
    setCurrentTab('candidate-history');
  };

  return (
    <div className="min-h-screen flex flex-col transition-colors duration-300 bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Main Navigation Header */}
      <Navbar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        currentUser={currentUser}
        language={language}
        setLanguage={setLanguage}
        theme={theme}
        setTheme={setTheme}
        onOpenCitizenGuide={() => setIsCitizenGuideOpen(true)}
      />

      {/* Community / Shared Mobile Kiosk Bar */}
      <SharedPhoneBar
        currentUser={currentUser}
        setCurrentTab={setCurrentTab}
        language={language}
      />

      {/* Citizen Audio & Visual Guide Modal */}
      <CitizenGuideModal
        isOpen={isCitizenGuideOpen}
        onClose={() => setIsCitizenGuideOpen(false)}
        language={language}
        onOpenSharedPhoneMode={() => setCurrentTab('vote')}
        onSelectLanguage={(l) => {
          setLanguage(l);
          ElectraChainStore.setLanguage(l);
        }}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8">
        {currentTab === 'home' && (
          <HomePage
            setCurrentTab={setCurrentTab}
            currentUser={currentUser}
            language={language}
            onOpenCitizenGuide={() => setIsCitizenGuideOpen(true)}
          />
        )}

        {currentTab === 'register' && (
          <VoterRegistration
            setCurrentTab={setCurrentTab}
            language={language}
          />
        )}

        {currentTab === 'verify-voter' && (
          <VoterVerification
            setCurrentTab={setCurrentTab}
            language={language}
          />
        )}

        {currentTab === 'login' && (
          <VoterLogin
            setCurrentTab={setCurrentTab}
            currentUser={currentUser}
            language={language}
          />
        )}

        {currentTab === 'dashboard' && (
          <ElectionDashboard
            setCurrentTab={setCurrentTab}
            currentUser={currentUser}
            language={language}
          />
        )}

        {currentTab === 'candidates' && (
          <CandidateProfiles
            setCurrentTab={setCurrentTab}
            currentUser={currentUser}
            onSelectCandidateToVote={handleSelectCandidateToVote}
            onViewCandidateHistory={handleViewCandidateHistory}
          />
        )}

        {currentTab === 'candidate-history' && (
          <CandidateHistoryPerformance
            initialCandidateId={selectedHistoryCandidateId}
            onClearInitialCandidate={() => setSelectedHistoryCandidateId('')}
            setCurrentTab={setCurrentTab}
          />
        )}

        {currentTab === 'vote' && (
          <VotingBooth
            setCurrentTab={setCurrentTab}
            currentUser={currentUser}
            selectedCandidateId={selectedCandidateToVote.candidateId}
            selectedElectionId={selectedCandidateToVote.electionId}
            language={language}
          />
        )}

        {currentTab === 'explorer' && (
          <BlockchainExplorer
            setCurrentTab={setCurrentTab}
          />
        )}

        {currentTab === 'verify-receipt' && (
          <ReceiptVerifier
            setCurrentTab={setCurrentTab}
            initialReceiptCode={initialReceiptCode}
          />
        )}

        {currentTab === 'results' && (
          <ElectionResults
            setCurrentTab={setCurrentTab}
            currentUser={currentUser}
            language={language}
          />
        )}

        {currentTab === 'live-charts' && (
          <LiveChartsView
            setCurrentTab={setCurrentTab}
            currentUser={currentUser}
            theme={theme}
          />
        )}

        {currentTab === 'security' && (
          <SecurityAudit
            setCurrentTab={setCurrentTab}
          />
        )}

        {currentTab === 'admin' && (
          <AdminDashboard
            setCurrentTab={setCurrentTab}
            currentUser={currentUser}
          />
        )}

        {currentTab === 'about' && (
          <AboutHelp />
        )}
      </main>

      {/* Floating Mother Tongue Voice Teleprompter & Waveform */}
      <VoiceAssistantBanner />

      {/* Footer with Real-time Node Status */}
      <Footer setCurrentTab={setCurrentTab} />

    </div>
  );
}
