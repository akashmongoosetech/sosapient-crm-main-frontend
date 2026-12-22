import React, { useState, useCallback, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mail,
  Sparkles,
  Zap,
  Brain,
  Search,
  FileText,
  Edit,
  RotateCcw,
  Palette,
  Eye,
  Copy,
  Download,
  Send,
  Loader2,
  AlertCircle,
  CheckCircle,
  Info,
  ChevronDown,
  ChevronUp,
  X,
  Plus,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Type,
  Heart,
  MessageSquare,
  Target,
  Users,
  Calendar,
  Clock,
  Shield,
  Layers,
  RefreshCw,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  fetchEmailCategories,
  fetchEmailTones,
  fetchEmailCategoryDetails,
  searchCrmRecordsForEmailGenerator,
  generateEmailApi,
  improveEmailApi,
  regenerateEmailApi,
  adjustEmailToneApi,
  fetchEmailGenerationHistory,
  fetchEmailGenerationAnalytics,
  type EmailCategory,
  type EmailTone,
  type EmailGeneratorCrmRecord,
  type EmailGeneratorResult,
  type EmailImprovementResult,
  type EmailGeneratorSearchResults,
  type EmailGenerationHistoryItem,
  type EmailGenerationHistoryResponse,
  type EmailGenerationAnalytics,
} from '../services/aiService';
import { CRM_BTN_PRIMARY, CRM_BTN_SECONDARY, CRM_BTN_GHOST, CRM_BTN_DANGER, CRM_INPUT, CRM_LABEL } from '../components/ui/CrmDesignSystem';

const CRM_CARD = 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl';

type CrmRecordType = 'lead' | 'deal' | 'account';

interface SelectedRecord {
  id: string;
  type: CrmRecordType;
  name: string;
  company_name: string;
  display: string;
}

interface AiSourceCard {
  type: string;
  id: string;
  code: string;
  title: string;
  subtitle: string;
  status: string;
  metric: string;
  route: string;
  searchQuery: string;
}

const TONE_COLORS: Record<string, string> = {
  Professional: 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300',
  Friendly: 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300',
  Empathetic: 'bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300',
  Enthusiastic: 'bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-300',
  Warm: 'bg-pink-100 text-pink-700 dark:bg-pink-900 dark:text-pink-300',
  Concise: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300',
  Persuasive: 'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300',
  Consultative: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900 dark:text-indigo-300',
};

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  cold_outreach: <Target className="w-5 h-5" />,
  warm_follow_up: <MessageSquare className="w-5 h-5" />,
  proposal_follow_up: <FileText className="w-5 h-5" />,
  meeting_request: <Calendar className="w-5 h-5" />,
  demo_follow_up: <Monitor className="w-5 h-5" />,
  re_engagement: <RotateCcw className="w-5 h-5" />,
  referral_request: <Users className="w-5 h-5" />,
  contract_renewal: <Shield className="w-5 h-5" />,
  upsell_cross_sell: <ArrowRight className="w-5 h-5" />,
  event_invitation: <Calendar className="w-5 h-5" />,
  thank_you: <Heart className="w-5 h-5" />,
  objection_handling: <Brain className="w-5 h-5" />,
  breakup_email: <X className="w-5 h-5" />,
  onboarding_welcome: <Sparkles className="w-5 h-5" />,
  feedback_request: <MessageSquare className="w-5 h-5" />,
};

function Monitor({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <line x1="8" y1="21" x2="16" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </svg>
  );
}

function CategoryCard({ category, isSelected, onClick, icon }: {
  category: EmailCategory;
  isSelected: boolean;
  onClick: () => void;
  icon: React.ReactNode;
}) {
  return (
    <motion.button
      onClick={onClick}
      className={`relative p-4 rounded-xl text-left transition-all duration-200 ${
        isSelected
          ? 'border-2 border-primary-500 bg-primary-50 dark:bg-primary-900/20 shadow-lg shadow-primary-500/10'
          : 'border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-primary-300 dark:hover:border-primary-700 hover:shadow-md'
      } ${CRM_CARD}`}
      whileHover={{ y: -2, scale: 1.01 }}
      whileTap={{ scale: 0.98 }}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="flex items-start gap-3">
        <div className={`flex-shrink-0 w-10 h-10 rounded-lg flex items-center justify-center ${
          isSelected ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400'
        }`}>
          {icon}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-gray-900 dark:text-white truncate">{category.name}</h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 line-clamp-2">{category.description}</p>
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium mt-2 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
            Default: {category.defaultTone}
          </span>
        </div>
        {isSelected && (
          <div className="absolute top-2 right-2 w-5 h-5 rounded-full border-2 border-primary-500 bg-primary-500 flex items-center justify-center">
            <CheckCircle className="w-3 h-3 text-white" />
          </div>
        )}
      </div>
    </motion.button>
  );
}

function ToneSelector({ tones, selectedTone, onChange }: {
  tones: EmailTone[];
  selectedTone: string;
  onChange: (tone: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {tones.map((tone) => (
        <motion.button
          key={tone.id}
          onClick={() => onChange(tone.id)}
          className={`px-3 py-1.5 rounded-full text-sm font-medium transition-all duration-200 capitalize ${TONE_COLORS[tone.id] || 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'} ${
            selectedTone === tone.id ? 'shadow-lg ring-2 ring-offset-2 ring-offset-white dark:ring-offset-gray-900' : 'hover:shadow-md'
          }`}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.2 }}
        >
          {tone.name}
        </motion.button>
      ))}
    </div>
  );
}

function RecordSearchInput({
  query,
  onQueryChange,
  selectedRecord,
  onRecordSelect,
  onClearRecord,
  results,
  isLoading,
  type,
  placeholder,
}: {
  query: string;
  onQueryChange: (q: string) => void;
  selectedRecord: SelectedRecord | null;
  onRecordSelect: (record: EmailGeneratorCrmRecord) => void;
  onClearRecord: () => void;
  results: EmailGeneratorCrmRecord[];
  isLoading: boolean;
  type: CrmRecordType;
  placeholder: string;
}) {
  const [showDropdown, setShowDropdown] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (inputRef.current && !inputRef.current.contains(event.target as Node) &&
          dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredResults = results.filter(r => r.type === type);

  const getStatusColor = (status?: string) => {
    if (!status) return 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300';
    const statusLower = status.toLowerCase();
    if (['new', 'open', 'active', 'hot'].includes(statusLower)) return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400';
    if (['qualified', 'won', 'closed', 'customer'].includes(statusLower)) return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400';
    if (['lost', 'closed_lost', 'inactive', 'cold'].includes(statusLower)) return 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400';
    if (['in_progress', 'negotiation', 'proposal', 'contacted'].includes(statusLower)) return 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400';
    return 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300';
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            onQueryChange(e.target.value);
            setShowDropdown(true);
          }}
          onFocus={() => setShowDropdown(true)}
          placeholder={placeholder}
          className={`${CRM_INPUT} pl-10 pr-10 ${selectedRecord ? 'bg-green-50 dark:bg-green-900/20 border-green-300 dark:border-green-700' : ''}`}
          disabled={selectedRecord !== null}
        />
        {selectedRecord && (
          <button
            onClick={onClearRecord}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            aria-label="Clear selection"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        {isLoading && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-primary-500 animate-spin" />
        )}
      </div>

      <AnimatePresence>
        {showDropdown && (query.length >= 2 || selectedRecord) && filteredResults.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute z-50 mt-1 w-full max-h-60 overflow-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-lg"
            role="listbox"
          >
            {filteredResults.map((record) => (
              <button
                key={record.id}
                onClick={() => {
                  onRecordSelect(record);
                  setShowDropdown(false);
                }}
                className="w-full px-3 py-2 text-left hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors flex items-center gap-3"
                role="option"
              >
                <div className="w-8 h-8 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">
                  {type === 'lead' && <Target className="w-4 h-4 text-primary-600 dark:text-primary-400" />}
                  {type === 'deal' && <FileText className="w-4 h-4 text-primary-600 dark:text-primary-400" />}
                  {type === 'account' && <Users className="w-4 h-4 text-primary-600 dark:text-primary-400" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-900 dark:text-white truncate">{record.name}</p>
                  <p className="text-sm text-gray-500 dark:text-gray-400 truncate">{record.company_name}</p>
                  <div className="flex items-center gap-2 mt-1">
                    {record.status && (
                      <span className={`px-2 py-0.5 text-xs font-medium rounded ${getStatusColor(record.status)}`}>
                        {record.status}
                      </span>
                    )}
                    {record.priority && (
                      <span className="px-2 py-0.5 text-xs font-medium bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400 rounded">
                        {record.priority}
                      </span>
                    )}
                    {record.stage && (
                      <span className="px-2 py-0.5 text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400 rounded">
                        {record.stage}
                      </span>
                    )}
                    {record.tier && (
                      <span className="px-2 py-0.5 text-xs font-medium bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400 rounded">
                        {record.tier}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-400 dark:text-gray-500">{record.code || record.display}</p>
                </div>
                <CheckCircle className="w-5 h-5 text-primary-500" />
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function AiContextPanel({ ragContext, crmContext, isExpanded, onToggle }: {
  ragContext: EmailGeneratorResult['ragContext'];
  crmContext: EmailGeneratorResult['crmContextUsed'];
  isExpanded: boolean;
  onToggle: () => void;
}) {
  if (!ragContext.sourcesUsed.length && !crmContext.lead && !crmContext.deal && !crmContext.account) {
    return null;
  }

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      className="border border-primary-200 dark:border-primary-800 bg-primary-50 dark:bg-primary-900/20 rounded-xl overflow-hidden"
    >
      <button
        onClick={onToggle}
        className="w-full px-4 py-3 flex items-center justify-between hover:bg-primary-100 dark:hover:bg-primary-900/30 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Brain className="w-5 h-5 text-primary-600 dark:text-primary-400" />
          <span className="font-medium text-gray-900 dark:text-white">AI Context Transparency</span>
          <span className="px-2 py-0.5 text-xs font-medium bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 rounded">
            {ragContext.mode}
          </span>
        </div>
        <ChevronDown className={`w-5 h-5 text-gray-500 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="px-4 pb-4 border-t border-primary-200 dark:border-primary-800"
          >
            {crmContext.lead && (
              <div className="mb-3 p-3 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
                <div className="flex items-center gap-2 mb-2">
                  <Target className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                  <span className="font-medium text-gray-900 dark:text-white">Lead Context</span>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-400">{crmContext.lead.name} — {crmContext.lead.company}</p>
              </div>
            )}
            {crmContext.deal && (
              <div className="mb-3 p-3 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
                <div className="flex items-center gap-2 mb-2">
                  <FileText className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                  <span className="font-medium text-gray-900 dark:text-white">Deal Context</span>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-400">{crmContext.deal.title}</p>
              </div>
            )}
            {crmContext.account && (
              <div className="mb-3 p-3 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
                <div className="flex items-center gap-2 mb-2">
                  <Users className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                  <span className="font-medium text-gray-900 dark:text-white">Account Context</span>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-400">{crmContext.account.name}</p>
              </div>
            )}
            {ragContext.sourcesUsed.length > 0 && (
              <div>
                <h4 className="font-medium text-gray-900 dark:text-white mb-2 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                  Knowledge Sources Used ({ragContext.sourcesUsed.length})
                </h4>
                <div className="space-y-2 max-h-60 overflow-auto">
                  {ragContext.sourcesUsed.map((source, idx) => (
                    <div key={idx} className="p-3 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-gray-900 dark:text-white truncate">{source.title}</p>
                          <p className="text-sm text-gray-500 dark:text-gray-400 truncate">{source.subtitle}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="px-2 py-0.5 text-xs bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded">
                              {source.status}
                            </span>
                            <span className="px-2 py-0.5 text-xs bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 rounded">
                              {source.metric}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function EmailEditor({
  subject,
  body,
  onSubjectChange,
  onBodyChange,
  isGenerating,
  onRegenerate,
  onImprove,
  onAdjustTone,
  onCopy,
  onDownload,
  onSend,
  tone,
  categoryName,
  keyPoints,
  personalizationTokens,
  estimatedReadTime,
  ctaSuggestion,
  recommendedTiming,
  mode,
  provider,
  model,
}: {
  subject: string;
  body: string;
  onSubjectChange: (s: string) => void;
  onBodyChange: (b: string) => void;
  isGenerating: boolean;
  onRegenerate: () => void;
  onImprove: () => void;
  onAdjustTone: () => void;
  onCopy: () => void;
  onDownload: () => void;
  onSend: () => void;
  tone: string;
  categoryName: string;
  keyPoints: string[];
  personalizationTokens: string[];
  estimatedReadTime: string;
  ctaSuggestion: string;
  recommendedTiming: string;
  mode: string;
  provider: string;
  model: string;
}) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showImproveDialog, setShowImproveDialog] = useState(false);
  const [improveInstruction, setImproveInstruction] = useState('');

  const handleImprove = () => {
    if (improveInstruction.trim()) {
      onImprove();
      setShowImproveDialog(false);
      setImproveInstruction('');
    }
  };

  return (
    <div className={`${CRM_CARD} flex flex-col h-full`}>
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-700 px-4 py-3">
        <div className="flex items-center gap-3">
          <Mail className="w-5 h-5 text-primary-600 dark:text-primary-400" />
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-white">Generated Email</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400">{categoryName} • {tone} tone</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`px-2 py-0.5 text-xs font-medium rounded ${
            mode === 'live_ai' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' :
            mode === 'deterministic_fallback' ? 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400' :
            'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'
          }`}>
            {mode === 'live_ai' ? 'AI Generated' : mode === 'deterministic_fallback' ? 'Template Fallback' : mode}
          </span>
          <button
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-4 space-y-4">
        <div>
          <label className={CRM_LABEL}>Subject Line</label>
          <input
            type="text"
            value={subject}
            onChange={(e) => onSubjectChange(e.target.value)}
            className={CRM_INPUT}
            placeholder="Email subject..."
            disabled={isGenerating}
          />
        </div>

        <div>
          <label className={CRM_LABEL}>Email Body</label>
          <textarea
            value={body}
            onChange={(e) => onBodyChange(e.target.value)}
            className={`${CRM_INPUT} font-mono text-sm min-h-[300px] resize-y`}
            placeholder="Email body will appear here..."
            disabled={isGenerating}
            spellCheck={true}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg">
            <h4 className="font-medium text-gray-900 dark:text-white mb-2 flex items-center gap-2">
              <Info className="w-4 h-4 text-primary-600 dark:text-primary-400" />
              Key Points Covered
            </h4>
            <ul className="space-y-1 text-sm text-gray-600 dark:text-gray-400">
              {keyPoints.map((point, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary-500" />
                  {point}
                </li>
              ))}
              {keyPoints.length === 0 && <li className="text-gray-400 dark:text-gray-500">None specified</li>}
            </ul>
          </div>

          <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg">
            <h4 className="font-medium text-gray-900 dark:text-white mb-2 flex items-center gap-2">
              <Type className="w-4 h-4 text-primary-600 dark:text-primary-400" />
              Personalization Tokens
            </h4>
            <div className="flex flex-wrap gap-1">
              {personalizationTokens.map((token, i) => (
                <span key={i} className="px-2 py-0.5 text-xs bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 rounded font-mono">
                  {token}
                </span>
              ))}
              {personalizationTokens.length === 0 && (
                <span className="text-xs text-gray-400 dark:text-gray-500">None detected</span>
              )}
            </div>
          </div>

          <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg">
            <h4 className="font-medium text-gray-900 dark:text-white mb-2 flex items-center gap-2">
              <Clock className="w-4 h-4 text-primary-600 dark:text-primary-400" />
              Estimated Read Time
            </h4>
            <p className="text-gray-600 dark:text-gray-400">{estimatedReadTime}</p>
          </div>

          <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg">
            <h4 className="font-medium text-gray-900 dark:text-white mb-2 flex items-center gap-2">
              <Target className="w-4 h-4 text-primary-600 dark:text-primary-400" />
              CTA Suggestion
            </h4>
            <p className="text-sm text-gray-600 dark:text-gray-400">{ctaSuggestion}</p>
          </div>

          <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg">
            <h4 className="font-medium text-gray-900 dark:text-white mb-2 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-primary-600 dark:text-primary-400" />
              Recommended Timing
            </h4>
            <p className="text-sm text-gray-600 dark:text-gray-400">{recommendedTiming}</p>
          </div>

          <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg">
            <h4 className="font-medium text-gray-900 dark:text-white mb-2 flex items-center gap-2">
              <Zap className="w-4 h-4 text-primary-600 dark:text-primary-400" />
              Model Info
            </h4>
            <p className="text-xs text-gray-500 dark:text-gray-400 font-mono">{provider} • {model}</p>
          </div>
        </div>
      </div>

      <div className="border-t border-gray-200 dark:border-gray-700 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            onClick={onCopy}
            className={`${CRM_BTN_GHOST} flex items-center gap-2`}
            disabled={isGenerating || !body}
          >
            <Copy className="w-4 h-4" />
            Copy
          </button>
          <button
            onClick={onDownload}
            className={`${CRM_BTN_GHOST} flex items-center gap-2`}
            disabled={isGenerating || !body}
          >
            <Download className="w-4 h-4" />
            Download .eml
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onRegenerate}
            className={`${CRM_BTN_SECONDARY} flex items-center gap-2`}
            disabled={isGenerating}
          >
            <RotateCcw className="w-4 h-4" />
            Regenerate
          </button>
          <button
            onClick={() => setShowImproveDialog(true)}
            className={`${CRM_BTN_SECONDARY} flex items-center gap-2`}
            disabled={isGenerating || !body}
          >
            <Sparkles className="w-4 h-4" />
            Improve
          </button>
          <button
            onClick={onAdjustTone}
            className={`${CRM_BTN_SECONDARY} flex items-center gap-2`}
            disabled={isGenerating || !body}
          >
            <Palette className="w-4 h-4" />
            Adjust Tone
          </button>
          <button
            onClick={onSend}
            className={`${CRM_BTN_PRIMARY} flex items-center gap-2`}
            disabled={isGenerating || !body}
          >
            <Send className="w-4 h-4" />
            Send Email
          </button>
        </div>
      </div>

      <AnimatePresence>
        {showImproveDialog && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
            onClick={() => setShowImproveDialog(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white dark:bg-gray-800 rounded-xl shadow-xl max-w-md w-full p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Improve Email</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                Describe how you'd like to improve the email (e.g., "Make it more concise", "Add more social proof", "Soften the tone")
              </p>
              <textarea
                value={improveInstruction}
                onChange={(e) => setImproveInstruction(e.target.value)}
                className={`${CRM_INPUT} min-h-[100px] resize-y mb-4`}
                placeholder="Enter improvement instructions..."
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <button onClick={() => setShowImproveDialog(false)} className={CRM_BTN_GHOST}>
                  Cancel
                </button>
                <button onClick={handleImprove} className={CRM_BTN_PRIMARY} disabled={!improveInstruction.trim()}>
                  Apply Improvements
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function EmailGeneratorPage() {
  const [categories, setCategories] = useState<EmailCategory[]>([]);
  const [tones, setTones] = useState<EmailTone[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('cold_outreach');
  const [selectedTone, setSelectedTone] = useState<string>('Professional');
  const [customContext, setCustomContext] = useState<string>('');
  const [additionalInstructions, setAdditionalInstructions] = useState<string>('');
  const [selectedRecord, setSelectedRecord] = useState<SelectedRecord | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<EmailGeneratorCrmRecord[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [generatedEmail, setGeneratedEmail] = useState<EmailGeneratorResult | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showCategoryDetails, setShowCategoryDetails] = useState(false);
  const [isContextExpanded, setIsContextExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<'generate' | 'history' | 'analytics'>('generate');
const [historyData, setHistoryData] = useState<EmailGenerationHistoryResponse | null>(null);
const [analyticsData, setAnalyticsData] = useState<EmailGenerationAnalytics | null>(null);
const [historyPage, setHistoryPage] = useState(1);
const [historyFilters, setHistoryFilters] = useState({ categoryId: '', action: '', status: '' });
const [isLoadingHistory, setIsLoadingHistory] = useState(false);
const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(false);
const [selectedHistoryItem, setSelectedHistoryItem] = useState<EmailGenerationHistoryItem | null>(null);

  useEffect(() => {
    loadCategories();
    loadTones();
  }, []);

  const loadCategories = async () => {
    try {
      const res = await fetchEmailCategories();
      setCategories(res.categories);
      if (res.categories.length > 0 && !selectedCategory) {
        setSelectedCategory(res.categories[0].id);
      }
    } catch (error) {
      console.error('Failed to load categories:', error);
      toast.error('Failed to load email categories');
    }
  };

  const loadTones = async () => {
    try {
      const res = await fetchEmailTones();
      setTones(res.tones);
    } catch (error) {
      console.error('Failed to load tones:', error);
    }
  };

  const handleSearch = useCallback(async (query: string) => {
    setSearchQuery(query);
    if (query.length < 2) {
      setSearchResults([]);
      return;
    }
    setIsSearching(true);
    try {
      const res = await searchCrmRecordsForEmailGenerator(query, undefined, 10);
      const allResults = [
        ...res.results.leads,
        ...res.results.deals,
        ...res.results.accounts,
      ];
      setSearchResults(allResults);
    } catch (error) {
      console.error('Search failed:', error);
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  }, []);

  const handleRecordSelect = (record: EmailGeneratorCrmRecord) => {
    setSelectedRecord({
      id: record.id,
      type: record.type,
      name: record.name,
      company_name: record.company_name,
      display: record.display,
    });
    setSearchQuery('');
  };

  const handleClearRecord = () => {
    setSelectedRecord(null);
  };

  const handleGenerate = async () => {
    if (!selectedCategory) {
      toast.error('Please select a category');
      return;
    }

    setIsGenerating(true);
    try {
      const payload: any = {
        categoryId: selectedCategory,
        tone: selectedTone,
        customContext,
        additionalInstructions,
      };

      if (selectedRecord) {
        if (selectedRecord.type === 'lead') payload.leadId = selectedRecord.id;
        else if (selectedRecord.type === 'deal') payload.dealId = selectedRecord.id;
        else if (selectedRecord.type === 'account') payload.accountId = selectedRecord.id;
      }

      const result = await generateEmailApi(payload);
      setGeneratedEmail(result);
      setActiveTab('generate');
      toast.success('Email generated successfully!');
    } catch (error: any) {
      console.error('Generation failed:', error);
      toast.error(error?.message || 'Failed to generate email');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRegenerate = async () => {
    if (!generatedEmail) return;
    setIsGenerating(true);
    try {
      const payload: any = {
        categoryId: selectedCategory,
        tone: selectedTone,
        customContext,
        previousSubject: generatedEmail.subject,
        previousBody: generatedEmail.body,
        regenerationInstruction: additionalInstructions,
      };

      if (selectedRecord) {
        if (selectedRecord.type === 'lead') payload.leadId = selectedRecord.id;
        else if (selectedRecord.type === 'deal') payload.dealId = selectedRecord.id;
        else if (selectedRecord.type === 'account') payload.accountId = selectedRecord.id;
      }

      const result = await regenerateEmailApi(payload);
      setGeneratedEmail(result);
      toast.success('Email regenerated!');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to regenerate email');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleImprove = async () => {
    if (!generatedEmail || !improveInstruction.trim()) return;
    setIsGenerating(true);
    try {
      const payload: any = {
        currentSubject: generatedEmail.subject,
        currentBody: generatedEmail.body,
        improvementInstruction: improveInstruction,
        categoryId: selectedCategory,
        tone: selectedTone,
      };

      if (selectedRecord) {
        if (selectedRecord.type === 'lead') payload.leadId = selectedRecord.id;
        else if (selectedRecord.type === 'deal') payload.dealId = selectedRecord.id;
        else if (selectedRecord.type === 'account') payload.accountId = selectedRecord.id;
      }

      const result = await improveEmailApi(payload);
      setGeneratedEmail(prev => prev ? { ...prev, ...result } : null);
      toast.success('Email improved!');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to improve email');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleAdjustTone = async () => {
    if (!generatedEmail) return;
    setIsGenerating(true);
    try {
      const payload: any = {
        currentSubject: generatedEmail.subject,
        currentBody: generatedEmail.body,
        newTone: selectedTone,
        categoryId: selectedCategory,
      };

      if (selectedRecord) {
        if (selectedRecord.type === 'lead') payload.leadId = selectedRecord.id;
        else if (selectedRecord.type === 'deal') payload.dealId = selectedRecord.id;
        else if (selectedRecord.type === 'account') payload.accountId = selectedRecord.id;
      }

      const result = await adjustEmailToneApi(payload);
      setGeneratedEmail(prev => prev ? { ...prev, ...result, tone: selectedTone } : null);
      toast.success(`Tone adjusted to ${selectedTone}!`);
    } catch (error: any) {
      toast.error(error?.message || 'Failed to adjust tone');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = () => {
    if (!generatedEmail) return;
    const text = `Subject: ${generatedEmail.subject}\n\n${generatedEmail.body}`;
    navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard!');
  };

  const handleDownload = () => {
    if (!generatedEmail) return;
    const content = `Subject: ${generatedEmail.subject}\n\n${generatedEmail.body}`;
    const blob = new Blob([content], { type: 'message/rfc822' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `email-${selectedCategory}-${Date.now()}.eml`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Downloaded as .eml file');
  };

  const handleSend = () => {
    if (!generatedEmail) return;
    toast.info('Send functionality - integrate with your email service');
  };

  const loadHistory = async (page = 1) => {
    setIsLoadingHistory(true);
    try {
      const res = await fetchEmailGenerationHistory({
        page,
        limit: 20,
        categoryId: historyFilters.categoryId || undefined,
        action: historyFilters.action || undefined,
        status: historyFilters.status || undefined,
      });
      setHistoryData(res);
      setHistoryPage(page);
    } catch (error) {
      console.error('Failed to load history:', error);
      toast.error('Failed to load generation history');
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const loadAnalytics = async () => {
    setIsLoadingAnalytics(true);
    try {
      const res = await fetchEmailGenerationAnalytics({ days: 30 });
      setAnalyticsData(res);
    } catch (error) {
      console.error('Failed to load analytics:', error);
      toast.error('Failed to load analytics');
    } finally {
      setIsLoadingAnalytics(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'history') {
      loadHistory(1);
    } else if (activeTab === 'analytics') {
      loadAnalytics();
    }
  }, [activeTab, historyFilters.categoryId, historyFilters.action, historyFilters.status]);

  const handleHistoryItemClick = (item: EmailGenerationHistoryItem) => {
    setSelectedHistoryItem(item);
    setGeneratedEmail({
      categoryId: item.categoryId,
      categoryName: item.categoryName,
      tone: item.tone,
      subject: item.subject,
      body: item.body,
      ctaSuggestion: item.ctaSuggestion || '',
      recommendedTiming: item.recommendedTiming || '',
      keyPointsCovered: item.keyPointsCovered || [],
      personalizationTokens: item.personalizationTokens || [],
      estimatedReadTime: item.estimatedReadTime || '',
      mode: item.mode,
      provider: item.provider || '',
      model: item.model || '',
      ragContext: item.ragContext || { mode: 'none', sourcesUsed: [] },
      crmContextUsed: item.crmContext || { lead: null, deal: null, account: null },
      safetyNotice: 'Draft only — review and personalize before sending.',
    });
    setActiveTab('generate');
  };

  const handleHistoryFilterChange = (key: string, value: string) => {
    setHistoryFilters(prev => ({ ...prev, [key]: value }));
    setHistoryPage(1);
  };

  const handleHistoryPageChange = (page: number) => {
    loadHistory(page);
  };

  const category = categories.find(c => c.id === selectedCategory);
  const categoryIcon = CATEGORY_ICONS[selectedCategory] || <Mail className="w-5 h-5" />;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="mb-8"
        >
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white flex items-center gap-3">
                <Mail className="w-8 h-8 text-primary-600 dark:text-primary-400" />
                AI Email Generator
              </h1>
              <p className="text-gray-500 dark:text-gray-400 mt-1">
                Generate personalized sales emails with AI-powered RAG context from your CRM data
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 text-sm font-medium bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 rounded-full flex items-center gap-1">
                <Zap className="w-4 h-4" />
                AI Powered
              </span>
            </div>
          </div>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.4, delay: 0.1 }}
            className="lg:col-span-1 space-y-6"
          >
            <div className={`${CRM_CARD} p-4 sticky top-24`}>
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                <Target className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                Email Category
              </h2>
              <div className="space-y-2 max-h-[400px] overflow-auto pr-1">
                {categories.map((cat, idx) => (
                  <CategoryCard
                    key={cat.id}
                    category={cat}
                    isSelected={selectedCategory === cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    icon={CATEGORY_ICONS[cat.id] || <Mail className="w-5 h-5" />}
                  />
                ))}
              </div>
            </div>

            <div className={`${CRM_CARD} p-4 sticky top-24`}>
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                <Palette className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                Tone
              </h2>
              <ToneSelector
                tones={tones}
                selectedTone={selectedTone}
                onChange={setSelectedTone}
              />
            </div>

            <div className={`${CRM_CARD} p-4 sticky top-24`}>
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                Context & Instructions
              </h2>
              <div className="space-y-4">
                <div>
                  <label className={CRM_LABEL}>Natural Language Context</label>
                  <textarea
                    value={customContext}
                    onChange={(e) => setCustomContext(e.target.value)}
                    className={CRM_INPUT}
                    rows={4}
                    placeholder="Describe the situation, goal, or key points you want the email to cover... e.g., 'Following up after demo, they liked the pricing but need CEO approval'"
                  />
                  <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                    Be specific about the recipient's situation, pain points, or previous conversations.
                  </p>
                </div>

                <div>
                  <label className={CRM_LABEL}>Additional Instructions (Optional)</label>
                  <textarea
                    value={additionalInstructions}
                    onChange={(e) => setAdditionalInstructions(e.target.value)}
                    className={CRM_INPUT}
                    rows={3}
                    placeholder="Specific guidance for the AI... e.g., 'Mention the 30% cost savings case study', 'Keep under 100 words'"
                  />
                </div>
              </div>
            </div>

            <div className={`${CRM_CARD} p-4 sticky top-24`}>
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                <Search className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                CRM Record (Optional)
              </h2>
              <div className="space-y-3">
                <div>
                  <label className={CRM_LABEL}>Search & Attach Record</label>
                  <RecordSearchInput
                    query={searchQuery}
                    onQueryChange={handleSearch}
                    selectedRecord={selectedRecord}
                    onRecordSelect={handleRecordSelect}
                    onClearRecord={handleClearRecord}
                    results={searchResults}
                    isLoading={isSearching}
                    type="lead"
                    placeholder="Search leads by name, company, email..."
                  />
                </div>
                <div>
                  <label className={CRM_LABEL}>&nbsp;</label>
                  <RecordSearchInput
                    query={searchQuery}
                    onQueryChange={handleSearch}
                    selectedRecord={selectedRecord}
                    onRecordSelect={handleRecordSelect}
                    onClearRecord={handleClearRecord}
                    results={searchResults}
                    isLoading={isSearching}
                    type="deal"
                    placeholder="Search deals by title, company, contact..."
                  />
                </div>
                <div>
                  <label className={CRM_LABEL}>&nbsp;</label>
                  <RecordSearchInput
                    query={searchQuery}
                    onQueryChange={handleSearch}
                    selectedRecord={selectedRecord}
                    onRecordSelect={handleRecordSelect}
                    onClearRecord={handleClearRecord}
                    results={searchResults}
                    isLoading={isSearching}
                    type="account"
                    placeholder="Search accounts by company, contact, email..."
                  />
                </div>

                {selectedRecord && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                        {selectedRecord.type === 'lead' && <Target className="w-4 h-4 text-green-600 dark:text-green-400" />}
                        {selectedRecord.type === 'deal' && <FileText className="w-4 h-4 text-green-600 dark:text-green-400" />}
                        {selectedRecord.type === 'account' && <Users className="w-4 h-4 text-green-600 dark:text-green-400" />}
                      </div>
                      <div>
                        <p className="font-medium text-gray-900 dark:text-white">{selectedRecord.name}</p>
                        <p className="text-sm text-gray-500 dark:text-gray-400">{selectedRecord.company_name}</p>
                      </div>
                    </div>
                    <button
                      onClick={handleClearRecord}
                      className="text-green-600 dark:text-green-400 hover:text-green-800 dark:hover:text-green-300"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </motion.div>
                )}
              </div>
            </div>

            <div className={`${CRM_CARD} p-4 sticky top-24`}>
              <button
                onClick={handleGenerate}
                disabled={isGenerating || !selectedCategory}
                className={`${CRM_BTN_PRIMARY} w-full flex items-center justify-center gap-2 py-3`}
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-5 h-5" />
                    Generate Email
                  </>
                )}
              </button>
              <p className="text-xs text-gray-400 dark:text-gray-500 text-center mt-2">
                Uses RAG to retrieve relevant CRM knowledge and generate personalized emails
              </p>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.4, delay: 0.2 }}
            className="lg:col-span-2 space-y-6"
          >
            <AnimatePresence mode="wait">
              {generatedEmail ? (
                <motion.div
                  key="email-editor"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.3 }}
                >
                  <EmailEditor
                    subject={generatedEmail.subject}
                    body={generatedEmail.body}
                    onSubjectChange={(s) => setGeneratedEmail(prev => prev ? { ...prev, subject: s } : null)}
                    onBodyChange={(b) => setGeneratedEmail(prev => prev ? { ...prev, body: b } : null)}
                    isGenerating={isGenerating}
                    onRegenerate={handleRegenerate}
                    onImprove={handleImprove}
                    onAdjustTone={handleAdjustTone}
                    onCopy={handleCopy}
                    onDownload={handleDownload}
                    onSend={handleSend}
                    tone={generatedEmail.tone}
                    categoryName={generatedEmail.categoryName}
                    keyPoints={generatedEmail.keyPointsCovered}
                    personalizationTokens={generatedEmail.personalizationTokens}
                    estimatedReadTime={generatedEmail.estimatedReadTime}
                    ctaSuggestion={generatedEmail.ctaSuggestion}
                    recommendedTiming={generatedEmail.recommendedTiming}
                    mode={generatedEmail.mode}
                    provider={generatedEmail.provider}
                    model={generatedEmail.model}
                  />

                  <AiContextPanel
                    ragContext={generatedEmail.ragContext}
                    crmContext={generatedEmail.crmContextUsed}
                    isExpanded={isContextExpanded}
                    onToggle={() => setIsContextExpanded(!isContextExpanded)}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="empty-state"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`${CRM_CARD} h-[500px] flex flex-col items-center justify-center text-center p-8`}
                >
                  <div className="w-20 h-20 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center mb-6">
                    <Mail className="w-10 h-10 text-primary-600 dark:text-primary-400" />
                  </div>
                  <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">No Email Generated Yet</h3>
                  <p className="text-gray-500 dark:text-gray-400 mb-6 max-w-md">
                    Select a category, choose a tone, add context, and optionally attach a CRM record. Then click "Generate Email" to create your personalized sales email.
                  </p>
                  <div className="flex items-center justify-center gap-4 text-sm text-gray-400 dark:text-gray-500">
                    <div className="flex items-center gap-1">
                      <Sparkles className="w-4 h-4" />
                      <span>AI-Powered</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Brain className="w-4 h-4" />
                      <span>RAG Context</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Shield className="w-4 h-4" />
                      <span>RBAC Compliant</span>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          {/* Tabs for Generate / History / Analytics */}
          <div className="flex items-center gap-1 mb-4 border-b border-gray-200 dark:border-gray-700">
            {[
              { id: 'generate', label: 'Generate', icon: <Sparkles className="w-4 h-4" /> },
              { id: 'history', label: 'History', icon: <Clock className="w-4 h-4" /> },
              { id: 'analytics', label: 'Analytics', icon: <AnalyticsIcon className="w-4 h-4" /> },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as 'generate' | 'history' | 'analytics')}
                className={`flex items-center gap-2 px-4 py-2 rounded-t-lg text-sm font-medium transition-all ${
                  activeTab === tab.id
                    ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300 border-b-2 border-primary-500'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          <AnimatePresence mode="wait">
            {activeTab === 'generate' && (
              <motion.div
                key="generate"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.3 }}
              >
                {generatedEmail ? (
                  <motion.div
                    key="email-editor"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -20 }}
                    transition={{ duration: 0.3 }}
                  >
                    <EmailEditor
                      subject={generatedEmail.subject}
                      body={generatedEmail.body}
                      onSubjectChange={(s) => setGeneratedEmail(prev => prev ? { ...prev, subject: s } : null)}
                      onBodyChange={(b) => setGeneratedEmail(prev => prev ? { ...prev, body: b } : null)}
                      isGenerating={isGenerating}
                      onRegenerate={handleRegenerate}
                      onImprove={handleImprove}
                      onAdjustTone={handleAdjustTone}
                      onCopy={handleCopy}
                      onDownload={handleDownload}
                      onSend={handleSend}
                      tone={generatedEmail.tone}
                      categoryName={generatedEmail.categoryName}
                      keyPoints={generatedEmail.keyPointsCovered}
                      personalizationTokens={generatedEmail.personalizationTokens}
                      estimatedReadTime={generatedEmail.estimatedReadTime}
                      ctaSuggestion={generatedEmail.ctaSuggestion}
                      recommendedTiming={generatedEmail.recommendedTiming}
                      mode={generatedEmail.mode}
                      provider={generatedEmail.provider}
                      model={generatedEmail.model}
                    />

                    <AiContextPanel
                      ragContext={generatedEmail.ragContext}
                      crmContext={generatedEmail.crmContextUsed}
                      isExpanded={isContextExpanded}
                      onToggle={() => setIsContextExpanded(!isContextExpanded)}
                    />
                  </motion.div>
                ) : (
                  <motion.div
                    key="empty-state"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`${CRM_CARD} h-[500px] flex flex-col items-center justify-center text-center p-8`}
                  >
                    <div className="w-20 h-20 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center mb-6">
                      <Mail className="w-10 h-10 text-primary-600 dark:text-primary-400" />
                    </div>
                    <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">No Email Generated Yet</h3>
                    <p className="text-gray-500 dark:text-gray-400 mb-6 max-w-md">
                      Select a category, choose a tone, add context, and optionally attach a CRM record. Then click "Generate Email" to create your personalized sales email.
                    </p>
                    <div className="flex items-center justify-center gap-4 text-sm text-gray-400 dark:text-gray-500">
                      <div className="flex items-center gap-1">
                        <Sparkles className="w-4 h-4" />
                        <span>AI-Powered</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Brain className="w-4 h-4" />
                        <span>RAG Context</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Shield className="w-4 h-4" />
                        <span>RBAC Compliant</span>
                      </div>
                    </div>
                  </motion.div>
                )}
              </motion.div>
            )}

            {activeTab === 'history' && (
              <motion.div
                key="history"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.3 }}
              >
                <div className={`${CRM_CARD} overflow-hidden`}>
                  {/* History Filters */}
                  <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex flex-wrap gap-4">
                    <div className="flex-1 min-w-[200px]">
                      <label className={CRM_LABEL}>Category</label>
                      <select
                        value={historyFilters.categoryId}
                        onChange={(e) => handleHistoryFilterChange('categoryId', e.target.value)}
                        className={CRM_INPUT}
                      >
                        <option value="">All Categories</option>
                        {categories.map(c => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex-1 min-w-[200px]">
                      <label className={CRM_LABEL}>Action</label>
                      <select
                        value={historyFilters.action}
                        onChange={(e) => handleHistoryFilterChange('action', e.target.value)}
                        className={CRM_INPUT}
                      >
                        <option value="">All Actions</option>
                        <option value="generate">Generate</option>
                        <option value="improve">Improve</option>
                        <option value="regenerate">Regenerate</option>
                        <option value="adjust_tone">Adjust Tone</option>
                      </select>
                    </div>
                    <div className="flex-1 min-w-[200px]">
                      <label className={CRM_LABEL}>Status</label>
                      <select
                        value={historyFilters.status}
                        onChange={(e) => handleHistoryFilterChange('status', e.target.value)}
                        className={CRM_INPUT}
                      >
                        <option value="">All Status</option>
                        <option value="draft">Draft</option>
                        <option value="sent">Sent</option>
                        <option value="archived">Archived</option>
                      </select>
                    </div>
                  </div>

                  {/* History List */}
                  {isLoadingHistory ? (
                    <div className="p-8 text-center">
                      <Loader2 className="w-8 h-8 animate-spin text-primary-500 mx-auto mb-2" />
                      <p className="text-gray-500 dark:text-gray-400">Loading history...</p>
                    </div>
                  ) : historyData?.items.length === 0 ? (
                    <div className="p-8 text-center">
                      <Clock className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-4" />
                      <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-1">No Generation History</h3>
                      <p className="text-gray-500 dark:text-gray-400">Generate some emails to see history here</p>
                    </div>
                  ) : (
                    <>
                      <div className="divide-y divide-gray-200 dark:divide-gray-700">
                        {historyData.items.map((item) => (
                          <button
                            key={item._id}
                            onClick={() => handleHistoryItemClick(item)}
                            className="w-full p-4 hover:bg-gray-50 dark:hover:bg-gray-800/50 text-left transition-colors flex items-start gap-4"
                          >
                            <div className="w-10 h-10 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center flex-shrink-0">
                              {CATEGORY_ICONS[item.categoryId] || <Mail className="w-5 h-5 text-primary-600 dark:text-primary-400" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <h4 className="font-medium text-gray-900 dark:text-white truncate">{item.subject}</h4>
                                <span className={`px-2 py-0.5 text-xs font-medium rounded ${TONE_COLORS[item.tone] || 'bg-gray-100 text-gray-700'}`}>
                                  {item.tone}
                                </span>
                              </div>
                              <p className="text-sm text-gray-500 dark:text-gray-400 truncate mt-1">{item.body.slice(0, 120)}...</p>
                              <div className="flex items-center gap-4 mt-2 text-xs text-gray-400 dark:text-gray-500">
                                <span className="flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-primary-500" />
                                  {item.categoryName}
                                </span>
                                <span className="flex items-center gap-1">
                                  <RotateCcw className="w-3 h-3" />
                                  {item.action}
                                </span>
                                <span className="flex items-center gap-1">
                                  <Calendar className="w-3 h-3" />
                                  {new Date(item.createdAt).toLocaleDateString()}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className={`px-2 py-1 text-xs font-medium rounded ${
                                item.status === 'sent' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' :
                                item.status === 'draft' ? 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400' :
                                'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'
                              }`}>
                                {item.status}
                              </span>
                              <ChevronRight className="w-4 h-4 text-gray-400" />
                            </div>
                          </button>
                        ))}
                      </div>

                      {/* Pagination */}
                      {historyData && historyData.pagination.totalPages > 1 && (
                        <div className="p-4 border-t border-gray-200 dark:border-gray-700 flex items-center justify-between">
                          <p className="text-sm text-gray-500 dark:text-gray-400">
                            Page {historyData.pagination.page} of {historyData.pagination.totalPages} ({historyData.pagination.total} total)
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleHistoryPageChange(historyData.pagination.page - 1)}
                              disabled={historyData.pagination.page === 1}
                              className={`${CRM_BTN_GHOST} disabled:opacity-50`}
                            >
                              <ChevronLeft className="w-4 h-4" />
                              Previous
                            </button>
                            <button
                              onClick={() => handleHistoryPageChange(historyData.pagination.page + 1)}
                              disabled={historyData.pagination.page === historyData.pagination.totalPages}
                              className={`${CRM_BTN_GHOST} disabled:opacity-50`}
                            >
                              Next
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </motion.div>
            )}

            {activeTab === 'analytics' && (
              <motion.div
                key="analytics"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.3 }}
              >
                {isLoadingAnalytics ? (
                  <div className={`${CRM_CARD} p-8 text-center`}>
                    <Loader2 className="w-8 h-8 animate-spin text-primary-500 mx-auto mb-2" />
                    <p className="text-gray-500 dark:text-gray-400">Loading analytics...</p>
                  </div>
                ) : analyticsData ? (
                  <div className="space-y-6">
                    {/* Summary Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className={`${CRM_CARD} p-6`}>
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-500 dark:text-gray-400">Total Generated</p>
                            <p className="text-3xl font-bold text-gray-900 dark:text-white">{analyticsData.totalGenerated}</p>
                          </div>
                          <div className="w-12 h-12 rounded-xl bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">
                            <Mail className="w-6 h-6 text-primary-600 dark:text-primary-400" />
                          </div>
                        </div>
                        <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">Last {analyticsData.periodDays} days</p>
                      </div>
                      <div className={`${CRM_CARD} p-6`}>
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-500 dark:text-gray-400">Avg Personalization</p>
                            <p className="text-3xl font-bold text-gray-900 dark:text-white">{analyticsData.avgPersonalizationTokens.toFixed(1)}</p>
                          </div>
                          <div className="w-12 h-12 rounded-xl bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                            <Type className="w-6 h-6 text-green-600 dark:text-green-400" />
                          </div>
                        </div>
                        <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">Tokens per email</p>
                      </div>
                      <div className={`${CRM_CARD} p-6`}>
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-500 dark:text-gray-400">Categories Used</p>
                            <p className="text-3xl font-bold text-gray-900 dark:text-white">{analyticsData.byCategory.length}</p>
                          </div>
                          <div className="w-12 h-12 rounded-xl bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center">
                            <Target className="w-6 h-6 text-purple-600 dark:text-purple-400" />
                          </div>
                        </div>
                        <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">Unique categories</p>
                      </div>
                      <div className={`${CRM_CARD} p-6`}>
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-500 dark:text-gray-400">AI vs Template</p>
                            <p className="text-3xl font-bold text-gray-900 dark:text-white">
                              {analyticsData.byMode.find(m => m.mode === 'live_ai')?.count || 0} / {analyticsData.byMode.find(m => m.mode === 'deterministic_fallback')?.count || 0}
                            </p>
                          </div>
                          <div className="w-12 h-12 rounded-xl bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center">
                            <Brain className="w-6 h-6 text-orange-600 dark:text-orange-400" />
                          </div>
                        </div>
                        <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">AI / Fallback</p>
                      </div>
                    </div>

                    {/* Charts */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      <div className={`${CRM_CARD} p-6`}>
                        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">By Category</h3>
                        <div className="space-y-3">
                          {analyticsData.byCategory.slice(0, 8).map((cat, idx) => (
                            <div key={cat.category} className="flex items-center gap-4">
                              <div className="w-8 h-8 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center flex-shrink-0">
                                {CATEGORY_ICONS[cat.category] || <Mail className="w-4 h-4 text-primary-600 dark:text-primary-400" />}
                              </div>
                              <div className="flex-1">
                                <p className="text-sm font-medium text-gray-900 dark:text-white">
                                  {categories.find(c => c.id === cat.category)?.name || cat.category}
                                </p>
                                <div className="h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden mt-1">
                                  <div
                                    className="h-full bg-primary-500 rounded-full transition-all duration-500"
                                    style={{ width: `${(cat.count / (analyticsData.byCategory[0]?.count || 1)) * 100}%` }}
                                  />
                                </div>
                              </div>
                              <span className="text-sm font-semibold text-gray-900 dark:text-white">{cat.count}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className={`${CRM_CARD} p-6`}>
                        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">By Tone</h3>
                        <div className="space-y-3">
                          {analyticsData.byTone.slice(0, 8).map((tone) => (
                            <div key={tone.tone} className="flex items-center gap-4">
                              <span
                                className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${TONE_COLORS[tone.tone] || 'bg-gray-100 text-gray-700'}`}
                              >
                                {tone.tone[0]}
                              </span>
                              <div className="flex-1">
                                <p className="text-sm font-medium text-gray-900 dark:text-white">{tone.tone}</p>
                                <div className="h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden mt-1">
                                  <div
                                    className="h-full bg-primary-500 rounded-full transition-all duration-500"
                                    style={{ width: `${(tone.count / (analyticsData.byTone[0]?.count || 1)) * 100}%` }}
                                  />
                                </div>
                              </div>
                              <span className="text-sm font-semibold text-gray-900 dark:text-white">{tone.count}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className={`${CRM_CARD} p-6`}>
                        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">By Action</h3>
                        <div className="space-y-3">
                          {analyticsData.byAction.map((action) => (
                            <div key={action.action} className="flex items-center gap-4">
                              <div className="w-8 h-8 rounded-lg bg-green-100 dark:bg-green-900/30 flex items-center justify-center flex-shrink-0">
                                {action.action === 'generate' && <Sparkles className="w-4 h-4 text-green-600 dark:text-green-400" />}
                                {action.action === 'improve' && <RotateCcw className="w-4 h-4 text-green-600 dark:text-green-400" />}
                                {action.action === 'regenerate' && <RefreshCw className="w-4 h-4 text-green-600 dark:text-green-400" />}
                                {action.action === 'adjust_tone' && <Palette className="w-4 h-4 text-green-600 dark:text-green-400" />}
                              </div>
                              <div className="flex-1">
                                <p className="text-sm font-medium text-gray-900 dark:text-white capitalize">{action.action.replace('_', ' ')}</p>
                                <div className="h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden mt-1">
                                  <div
                                    className="h-full bg-green-500 rounded-full transition-all duration-500"
                                    style={{ width: `${(action.count / (analyticsData.byAction[0]?.count || 1)) * 100}%` }}
                                  />
                                </div>
                              </div>
                              <span className="text-sm font-semibold text-gray-900 dark:text-white">{action.count}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className={`${CRM_CARD} p-6`}>
                        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">By Mode</h3>
                        <div className="space-y-3">
                          {analyticsData.byMode.map((mode) => (
                            <div key={mode.mode} className="flex items-center gap-4">
                              <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                                style={{ background: mode.mode === 'live_ai' ? '#dcfce7' : '#fef3c7', color: mode.mode === 'live_ai' ? '#166534' : '#92400e' }}
                              >
                                {mode.mode === 'live_ai' ? <Brain className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                              </div>
                              <div className="flex-1">
                                <p className="text-sm font-medium text-gray-900 dark:text-white capitalize">{mode.mode.replace('_', ' ')}</p>
                                <div className="h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden mt-1">
                                  <div
                                    className="h-full rounded-full transition-all duration-500"
                                    style={{
                                      width: `${(mode.count / (analyticsData.byMode[0]?.count || 1)) * 100}%`,
                                      background: mode.mode === 'live_ai' ? '#22c55e' : '#f59e0b'
                                    }}
                                  />
                                </div>
                              </div>
                              <span className="text-sm font-semibold text-gray-900 dark:text-white">{mode.count}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Recent Activity */}
                    <div className={`${CRM_CARD} p-6`}>
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Recent Activity</h3>
                      {analyticsData.recentActivity.length === 0 ? (
                        <p className="text-gray-500 dark:text-gray-400 text-center py-8">No recent activity</p>
                      ) : (
                        <div className="divide-y divide-gray-200 dark:divide-gray-700">
                          {analyticsData.recentActivity.map((item, idx) => (
                            <div key={idx} className="py-3 flex items-center gap-4">
                              <div className="w-8 h-8 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center flex-shrink-0">
                                {CATEGORY_ICONS[item.categoryId] || <Mail className="w-4 h-4 text-primary-600 dark:text-primary-400" />}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="font-medium text-gray-900 dark:text-white truncate">{item.subject}</p>
                                <p className="text-sm text-gray-500 dark:text-gray-400 flex items-center gap-4">
                                  <span className="flex items-center gap-1">
                                    <span className={`w-1.5 h-1.5 rounded-full ${TONE_COLORS[item.tone] || 'bg-gray-300'}`} />
                                    {item.tone}
                                  </span>
                                  <span className="flex items-center gap-1">
                                    <RotateCcw className="w-3 h-3" />
                                    {item.action}
                                  </span>
                                  <span className="flex items-center gap-1">
                                    <Calendar className="w-3 h-3" />
                                    {new Date(item.createdAt).toLocaleDateString()}
                                  </span>
                                </p>
                              </div>
                              <span className={`px-2 py-1 text-xs font-medium rounded ${TONE_COLORS[item.mode] || 'bg-gray-100 text-gray-700'}`}>
                                {item.mode}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className={`${CRM_CARD} p-8 text-center`}>
                    <AnalyticsIcon className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-4" />
                    <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-1">Analytics Unavailable</h3>
                    <p className="text-gray-500 dark:text-gray-400">Generate some emails to see analytics</p>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function AnalyticsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="17" width="4" height="4" />
      <rect x="9" y="11" width="4" height="10" />
      <rect x="15" y="5" width="4" height="16" />
      <rect x="21" y="14" width="4" height="7" />
    </svg>
  );
}