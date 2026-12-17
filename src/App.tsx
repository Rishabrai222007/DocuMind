/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Upload, 
  FileText, 
  Send, 
  MessageCircle, 
  Sparkles, 
  BrainCircuit, 
  X,
  Loader2,
  ChevronRight,
  HelpCircle,
  FileSearch,
  Image as ImageIcon,
  CheckCircle2,
  Languages,
  MessageSquareQuote,
  ClipboardCheck,
  Copy,
  Zap,
  BookOpen,
  Printer,
  Download,
  LogIn,
  LogOut,
  Mail,
  FolderOpen,
  Bookmark,
  Trash2,
  ShieldCheck,
  ShieldAlert
} from "lucide-react";
import Markdown from "react-markdown";
import { cn } from "@/src/lib/utils";

// Firebase imports
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut,
  sendEmailVerification,
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  User as FirebaseUser 
} from "firebase/auth";
import { 
  collection, 
  doc, 
  setDoc, 
  getDocs, 
  deleteDoc, 
  query, 
  orderBy,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { auth, db } from "./firebase";
import { FILE_TYPES, LANGUAGES, MAX_BYTES, MAX_FILES, MAX_QUESTION_LENGTH, TONES } from "./documentOptions";

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface SavedAnalysis {
  id: string;
  filenames: string[];
  summary: string;
  tasks?: string;
  createdAt: string | Timestamp;
}

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  useEffect(() => {
    if (auth) return onAuthStateChanged(auth, current => setUser(current?.emailVerified ? current : null));
  }, []);

  if (!auth || !db) {
    return <p role="alert" className="p-8">DocuMind needs Firebase configuration before sign-in is available.</p>;
  }
  // A session change discards files, results and pending state updates from the previous account.
  return <Workspace key={user?.uid ?? "signed-out"} currentUser={user} />;
}

function Workspace({ currentUser }: { currentUser: FirebaseUser | null }) {
  const [files, setFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState("English");
  const [selectedTone, setSelectedTone] = useState("Professional");
  const [copied, setCopied] = useState(false);
  const [isExtractingAction, setIsExtractingAction] = useState(false);

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);
  
  const [savedAnalyses, setSavedAnalyses] = useState<SavedAnalysis[]>([]);
  const [showLibrary, setShowLibrary] = useState(false);
  const [isSavingAnalysis, setIsSavingAnalysis] = useState(false);
  
  const chatEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (currentUser) void fetchSavedAnalyses(currentUser.uid);
  }, [currentUser]);

  const fetchSavedAnalyses = async (uid: string) => {
    const path = `users/${uid}/analyses`;
    try {
      const q = query(collection(db, path), orderBy("createdAt", "desc"));
      const querySnapshot = await getDocs(q);
      const list: SavedAnalysis[] = [];
      querySnapshot.forEach(snapshot => {
        const data = snapshot.data();
        if (Array.isArray(data.filenames) && data.filenames.every(name => typeof name === "string")
            && typeof data.summary === "string") {
          list.push({
            id: snapshot.id, filenames: data.filenames, summary: data.summary,
            tasks: typeof data.tasks === "string" ? data.tasks : "",
            createdAt: data.createdAt,
          });
        }
      });
      setSavedAnalyses(list);
    } catch {
      setError("Could not load the library. Please try again.");
    }
  };

  const saveCurrentAnalysis = async () => {
    if (!currentUser) {
      setShowAuthModal(true);
      return;
    }
    if (!summary) return;
    setIsSavingAnalysis(true);
    
    const path = `users/${currentUser.uid}/analyses`;
    const analysisId = `analysis_${Date.now()}`;
    const fNames = files.map(f => f.name);
    
    try {
      const data = {
        userId: currentUser.uid,
        filenames: fNames,
        summary,
        tasks: chatMessages.find(m => m.role === "assistant" && m.content.startsWith("### 📋 Action Items Extracted"))?.content || "",
        createdAt: serverTimestamp(),
      };

      await setDoc(doc(db, path, analysisId), data);
      await fetchSavedAnalyses(currentUser.uid);
      alert("Analysis saved to your cloud library.");
    } catch {
      alert("Could not save the analysis. Please try again.");
    } finally {
      setIsSavingAnalysis(false);
    }
  };

  const deleteSavedAnalysis = async (analysisId: string) => {
    if (!currentUser) return;
    try {
      await deleteDoc(doc(db, "users", currentUser.uid, "analyses", analysisId));
      setSavedAnalyses(prev => prev.filter(item => item.id !== analysisId));
    } catch {
      alert("Could not delete this analysis. Please try again.");
    }
  };
  const loadSavedAnalysis = (item: SavedAnalysis) => {
    setFiles([]);
    setSummary(item.summary);
    const initialMsgs: Message[] = [
      { role: 'assistant', content: "Only the saved analysis is available. Start a new upload to ask questions about the original files." }
    ];
    if (item.tasks) {
      initialMsgs.push({ role: 'assistant', content: item.tasks });
    }
    setChatMessages(initialMsgs);
    setShowLibrary(false);
  };

  const closeAuth = () => {
    setShowAuthModal(false);
    setPasswordInput("");
    setEmailInput("");
    setAuthError(null);
    setVerificationSent(false);
    setAuthMode("login");
  };

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const { user } = await signInWithPopup(auth, new GoogleAuthProvider());
      if (!user.emailVerified) {
        await signOut(auth);
        setAuthError("Please use a Google account with a verified email.");
      }
    } catch {
      setAuthError("Google sign-in failed. Please try again.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEmail = async (event: React.FormEvent) => {
    event.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    setVerificationSent(false);
    const signIn = authMode === "signup" ? createUserWithEmailAndPassword : signInWithEmailAndPassword;
    try {
      const { user } = await signIn(auth, emailInput.trim(), passwordInput);
      if (!user.emailVerified) {
        setAuthMode("login");
        try {
          await sendEmailVerification(user);
          setVerificationSent(true);
        } catch {
          setAuthError("Could not send the verification link. Sign in again later to retry.");
        } finally {
          await signOut(auth);
        }
      }
    } catch {
      setAuthError("Check your email and password, or try again later.");
    } finally {
      setPasswordInput("");
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch {
      alert("Sign-out failed. Please try again.");
    }
  };

  const postDocuments = async (endpoint: string, body: FormData) => {
    if (!currentUser || auth.currentUser?.uid !== currentUser.uid) {
      throw new Error("Please sign in again.");
    }
    const token = await currentUser.getIdToken();
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      body,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not process documents.");
    return data;
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, isProcessing]);

  const validateFiles = (newFiles: File[]) => {
    const totalSize = [...files, ...newFiles].reduce((acc, f) => acc + f.size, 0);
    const totalCount = files.length + newFiles.length;

    if (totalCount > MAX_FILES) {
      setError("Maximum 10 files allowed.");
      return false;
    }
    if (totalSize > MAX_BYTES) {
      setError("Total size exceeds 25 MiB.");
      return false;
    }

    const invalidFiles = newFiles.filter(f => !FILE_TYPES.includes(f.type) || !f.size);
    if (invalidFiles.length > 0) {
      setError("Only PDF, JPEG, PNG, and WebP files are supported.");
      return false;
    }

    return true;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const selectedFiles = Array.from(e.target.files);
      if (validateFiles(selectedFiles)) {
        setFiles(prev => [...prev, ...selectedFiles]);
        setError(null);
      }
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (!currentUser) {
      setShowAuthModal(true);
      return;
    }
    if (e.dataTransfer.files) {
      const droppedFiles = Array.from(e.dataTransfer.files);
      if (validateFiles(droppedFiles)) {
        setFiles(prev => [...prev, ...droppedFiles]);
        setError(null);
      }
    }
  };

  const processFile = async () => {
    if (files.length === 0) return;

    setIsProcessing(true);
    setError(null);
    setSummary(null);
    setChatMessages([]);

    const formData = new FormData();
    files.forEach(f => formData.append("files", f));
    formData.append("language", selectedLanguage);
    formData.append("tone", selectedTone);

    try {
      const data = await postDocuments("/api/process-document", formData);

      setSummary(data.result);
      setChatMessages([
        { role: 'assistant', content: "Documents analyzed! You can now ask me any questions about their combined content." }
      ]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const synthesizeBook = async () => {
    if (files.length === 0 || isSynthesizing) return;
    setIsSynthesizing(true);
    setError(null);

    const formData = new FormData();
    files.forEach(f => formData.append("files", f));
    formData.append("language", selectedLanguage);

    try {
      const data = await postDocuments("/api/synthesize-book", formData);

      setSummary(data.result);
      setChatMessages(prev => [
        ...prev,
        { role: 'assistant', content: "# 📚 Book Synthesis Complete\nI have unified the knowledge from all documents into a cohesive digital book structure. You can read it in the analysis panel on the left." }
      ]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSynthesizing(false);
    }
  };

  const extractActionItems = async () => {
    if (files.length === 0 || isExtractingAction) return;
    setIsExtractingAction(true);
    
    const formData = new FormData();
    files.forEach(f => formData.append("files", f));

    try {
      const data = await postDocuments("/api/extract-actions", formData);
      
      setChatMessages(prev => [...prev, { role: 'assistant', content: `### 📋 Action Items Extracted\n\n${data.result}` }]);
    } catch (err: any) {
      setError("Failed to extract actions");
    } finally {
      setIsExtractingAction(false);
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputValue.trim() || files.length === 0 || isProcessing) return;

    const question = inputValue.trim();
    setChatMessages(prev => [...prev, { role: 'user', content: question }]);
    setInputValue("");
    setIsProcessing(true);

    const formData = new FormData();
    files.forEach(f => formData.append("files", f));
    formData.append("question", question);
    formData.append("language", selectedLanguage);
    formData.append("tone", selectedTone);

    try {
      const data = await postDocuments("/api/chat", formData);

      setChatMessages(prev => [...prev, { role: 'assistant', content: data.result }]);
    } catch (err: any) {
      setError(err.message);
      setChatMessages(prev => [...prev, { role: 'assistant', content: "Sorry, I encountered an error. Please try again." }]);
    } finally {
      setIsProcessing(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const reset = () => {
    setFiles([]);
    setSummary(null);
    setChatMessages([]);
    setInputValue("");
    setError(null);
  };

  const removeFile = (idx: number) => {
    setFiles(prev => prev.filter((_, i) => i !== idx));
  };

  const getFileIcon = (fileItem?: File) => {
    const f = fileItem || (files.length > 0 ? files[0] : null);
    if (!f) return <Upload size={32} />;
    if (f.type === "application/pdf") return <FileText size={32} className="text-red-500" />;
    if (f.type.startsWith("image/")) return <ImageIcon size={32} className="text-blue-500" />;
    return <FileText size={32} />;
  };

  const printSummary = () => {
    window.print();
  };

  const downloadAsText = () => {
    if (!summary) return;
    const blob = new Blob([summary], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DocuMind_Analysis_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-[100dvh] bg-[#FDFCFB] text-[#1D1D1F] font-sans selection:bg-orange-100 selection:text-orange-900 border-t-4 border-orange-600">
      {/* Navigation */}
      <nav className="sticky top-0 z-50 bg-white/90 backdrop-blur-xl border-b border-gray-100 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 sm:h-20 flex items-center justify-between">
          <div className="flex items-center gap-3" id="logo">
            <div className="w-10 h-10 bg-orange-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-orange-200 active:rotate-12 transition-transform cursor-pointer">
              <BrainCircuit size={24} />
            </div>
            <div className="flex flex-col -space-y-0.5 sm:-space-y-1">
              <span className="font-extrabold text-xl sm:text-2xl tracking-tighter font-display">DocuMind</span>
            </div>
          </div>
          
          <div className="flex items-center gap-2 sm:gap-4">
            {/* My Library Button */}
            <button 
              onClick={() => {
                if (currentUser) {
                  setShowLibrary(true);
                } else {
                  setShowAuthModal(true);
                }
              }}
              className="flex items-center gap-2 text-xs font-black text-gray-700 hover:text-orange-600 transition-all px-4 py-2 rounded-full hover:bg-orange-50 border border-gray-200 hover:border-orange-100 shadow-sm outline-none"
              id="library-btn"
            >
              <FolderOpen size={16} className="text-gray-400 group-hover:text-orange-600 hover:rotate-6 transition-all" />
              <span className="hidden sm:inline">LIBRARY</span>
              {currentUser && savedAnalyses.length > 0 && (
                <span className="bg-orange-600 text-white text-[10px] w-5 h-5 rounded-full flex items-center justify-center font-black animate-pulse">
                  {savedAnalyses.length}
                </span>
              )}
            </button>

            {/* Profile Greeting / Login Trigger */}
            {currentUser ? (
              <div className="flex items-center gap-2.5 bg-gray-50 border border-gray-200 p-1 pr-3 sm:pr-4 rounded-full pl-1.5 shadow-sm">
                <div className="w-8 h-8 rounded-full bg-orange-600 text-white flex items-center justify-center font-black text-xs shadow-md overflow-hidden relative group">
                  <span>{(currentUser.displayName || currentUser.email || "U").charAt(0).toUpperCase()}</span>
                </div>
                <div className="hidden sm:flex flex-col -space-y-0.5 max-w-[120px]">
                  <span className="text-[10px] font-black text-gray-900 truncate">
                    {currentUser.displayName || currentUser.email?.split('@')[0]}
                  </span>
                  <span className="text-[8px] font-bold text-green-600 uppercase tracking-wider">Cloud Active</span>
                </div>
                <button 
                  onClick={handleSignOut}
                  className="p-1 hover:text-red-600 text-gray-400 transition-colors bg-white hover:bg-red-50 border border-gray-100 rounded-full active:scale-90"
                  title="Sign Out"
                >
                  <LogOut size={14} />
                </button>
              </div>
            ) : (
              <button 
                onClick={() => { setAuthMode('login'); setShowAuthModal(true); }}
                className="flex items-center gap-2 text-xs font-black bg-orange-600 text-white hover:bg-orange-700 transition-all px-4 sm:px-5 py-2 sm:py-2.5 rounded-full shadow-lg shadow-orange-100 uppercase italic outline-none"
              >
                <LogIn size={13} />
                <span>Sign In</span>
              </button>
            )}

            <div 
              className="hidden md:flex items-center gap-2 text-xs font-black text-emerald-600 bg-emerald-50/60 border border-emerald-100 px-4 py-2 rounded-full shadow-sm"
              id="security-badge"
            >
              <ShieldCheck size={14} className="text-emerald-500" />
              <span>{currentUser ? "EMAIL VERIFIED" : "SIGN-IN REQUIRED"}</span>
            </div>
            
            {files.length > 0 && (
              <button 
                onClick={reset}
                className="text-xs sm:text-sm font-black text-gray-900 transition-all flex items-center gap-2 bg-gray-50 px-4 py-2.5 sm:px-5 sm:py-3 rounded-full border border-gray-200 hover:bg-red-50 hover:text-red-600 hover:border-red-100 active:scale-95 shadow-sm"
                id="reset-btn"
              >
                <X size={16} strokeWidth={3} />
                <span className="hidden sm:inline uppercase tracking-wider">New</span>
              </button>
            )}
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-12">
        {!summary ? (
          <div className="max-w-3xl mx-auto space-y-8 sm:space-y-12 pb-20">
            <div className="text-center space-y-6 sm:space-y-8 py-4 sm:py-0">
              <motion.div
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                className="inline-flex items-center gap-2 bg-orange-100/50 text-orange-700 px-5 py-2 rounded-full text-[10px] sm:text-xs font-black tracking-[0.15em] border border-orange-200/50 shadow-sm uppercase"
              >
                <Sparkles size={14} className="animate-pulse" />
                AI-Powered Intelligence
              </motion.div>
              
              <div className="space-y-3 sm:space-y-4">
                <motion.h1 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-4xl sm:text-7xl font-black tracking-tight text-gray-900 leading-[1.1] font-display"
                  id="hero-title"
                >
                  Understand any <br className="hidden sm:block" />
                  document in <span className="text-orange-600 relative inline-block">
                    seconds
                    <svg className="absolute -bottom-2 left-0 w-full h-2 text-orange-200/60" viewBox="0 0 100 10" preserveAspectRatio="none">
                      <path d="M0 5 Q 50 10 100 5" stroke="currentColor" strokeWidth="8" fill="transparent" strokeLinecap="round" />
                    </svg>
                  </span>
                </motion.h1>
                <motion.p 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 }}
                  className="text-base sm:text-xl text-gray-500 font-medium max-w-xl mx-auto leading-relaxed px-4"
                  id="hero-subtitle"
                >
                  Sign in to analyze files with Google Gemini. Each request sends the selected files and your question to Gemini. Only upload content you have permission to share.
                </motion.p>
              </div>
            </div>

            {/* Config Panel */}
            <motion.div 
               initial={{ opacity: 0, y: 10 }}
               animate={{ opacity: 1, y: 0 }}
               transition={{ delay: 0.15 }}
               className="bg-white border border-gray-100 rounded-[2rem] sm:rounded-[3rem] p-6 sm:p-10 shadow-2xl shadow-gray-200/50 grid md:grid-cols-2 gap-8 relative overflow-hidden"
            >
               <div className="absolute top-0 right-0 w-32 h-32 bg-orange-50/50 -mr-16 -mt-16 rounded-full blur-3xl"></div>
               
               <div className="space-y-5 relative z-10">
                  <label className="text-[10px] sm:text-xs font-black text-gray-400 flex items-center gap-2 tracking-[0.2em] uppercase">
                    <Languages size={14} className="text-orange-500" /> Target Language
                  </label>
                  <div className="flex flex-wrap gap-2 sm:gap-3">
                    {LANGUAGES.slice(0, 4).map(lang => (
                      <button 
                        key={lang}
                        onClick={() => setSelectedLanguage(lang)}
                        className={cn(
                          "px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition-all border outline-none active:scale-95",
                          selectedLanguage === lang 
                            ? "bg-orange-600 text-white border-orange-600 shadow-xl shadow-orange-200" 
                            : "bg-gray-50 text-gray-600 border-transparent hover:border-orange-200 hover:bg-white"
                        )}
                      >
                        {lang}
                      </button>
                    ))}
                    <select 
                      value={LANGUAGES.includes(selectedLanguage) ? selectedLanguage : selectedLanguage}
                      onChange={(e) => setSelectedLanguage(e.target.value)}
                      className="px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold bg-gray-50 text-gray-600 border border-transparent hover:border-orange-200 hover:bg-white outline-none cursor-pointer transition-all active:scale-95"
                    >
                      {!LANGUAGES.slice(0,4).includes(selectedLanguage) && <option value={selectedLanguage}>{selectedLanguage}</option>}
                      {LANGUAGES.slice(4).map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </div>
               </div>
               <div className="space-y-5 relative z-10">
                  <label className="text-[10px] sm:text-xs font-black text-gray-400 flex items-center gap-2 tracking-[0.2em] uppercase">
                    <MessageSquareQuote size={14} className="text-orange-500" /> Output Tone
                  </label>
                  <div className="flex flex-wrap gap-2 sm:gap-3">
                    {TONES.map(tone => (
                      <button 
                        key={tone}
                        onClick={() => setSelectedTone(tone)}
                        className={cn(
                          "px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition-all border outline-none active:scale-95",
                          selectedTone === tone 
                            ? "bg-orange-600 text-white border-orange-600 shadow-xl shadow-orange-200" 
                            : "bg-gray-50 text-gray-600 border-transparent hover:border-orange-200 hover:bg-white"
                        )}
                      >
                        {tone}
                      </button>
                    ))}
                  </div>
               </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.2 }}
              className={cn(
                "relative group cursor-pointer transition-all duration-500 ring-4 ring-transparent hover:ring-orange-50 rounded-[2.5rem] sm:rounded-[4rem]",
                isDragging ? "scale-[1.02]" : ""
              )}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => currentUser ? fileInputRef.current?.click() : setShowAuthModal(true)}
              id="drop-zone"
            >
              <input 
                type="file" 
                className="hidden" 
                ref={fileInputRef}
                onChange={handleFileChange}
                accept=".pdf,image/png,image/jpeg,image/webp"
                multiple
              />
              
              <div className={cn(
                "border-2 border-dashed rounded-[2.5rem] sm:rounded-[4rem] p-10 sm:p-20 transition-all flex flex-col items-center gap-6 sm:gap-8 text-center shadow-inner overflow-hidden",
                isDragging 
                  ? "border-orange-500 bg-orange-50/80" 
                  : "border-gray-200 bg-white hover:border-orange-300 hover:shadow-2xl hover:shadow-orange-100/20"
              )}>
                <motion.div 
                  layout
                  className={cn(
                    "w-24 h-24 sm:w-32 sm:h-32 rounded-[2rem] sm:rounded-[2.5rem] flex items-center justify-center transition-all duration-500 shadow-2xl relative z-10",
                    isDragging 
                      ? "bg-orange-500 text-white" 
                      : (files.length > 0 ? "bg-white border border-gray-100" : "bg-orange-50 text-orange-600")
                  )}
                >
                  <div className="absolute inset-0 bg-white/20 rounded-[2rem] sm:rounded-[2.5rem] animate-pulse"></div>
                  {getFileIcon()}
                </motion.div>
                
                <div className="space-y-4 relative z-10 w-full max-w-xl">
                  {files.length > 0 ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {files.map((f, i) => (
                           <motion.div 
                            key={i}
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            className="flex items-center gap-3 bg-gray-50 px-4 py-3 rounded-2xl border border-gray-200 group/file"
                           >
                            <div className="flex-shrink-0">
                              {f.type === "application/pdf" ? <FileText size={18} className="text-red-500" /> : <ImageIcon size={18} className="text-blue-500" />}
                            </div>
                            <span className="font-bold text-gray-900 truncate text-xs flex-1 text-left">
                              {f.name}
                            </span>
                            <button 
                              onClick={(e) => { e.stopPropagation(); removeFile(i); }}
                              className="p-1 hover:bg-red-100 hover:text-red-600 rounded-lg text-gray-400 transition-colors"
                            >
                              <X size={14} strokeWidth={3} />
                            </button>
                           </motion.div>
                        ))}
                      </div>
                      <p className="text-[10px] sm:text-xs text-orange-600 font-black uppercase tracking-[0.2em] bg-orange-50/50 py-2 inline-block px-4 rounded-full">
                        {files.length} FILES • {(files.reduce((acc, f) => acc + f.size, 0) / 1024 / 1024).toFixed(2)} MB TOTAL • READY
                      </p>
                    </div>
                  ) : (
                    <>
                      <p className="text-2xl sm:text-4xl font-black text-gray-900 font-display tracking-tight leading-tight">
                        Drop documents <br className="hidden sm:block" /> to unlock insights
                      </p>
                      <p className="text-gray-500 font-medium text-sm sm:text-lg">
                        Up to 10 files (PDF, PNG, JPG, WebP), 25 MiB total
                      </p>
                    </>
                  )}
                </div>
              </div>
            </motion.div>

            {files.length > 0 && !isProcessing && !isSynthesizing && (
              <motion.div 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-col sm:flex-row justify-center gap-4 pt-2"
              >
                <button
                  onClick={processFile}
                  className="bg-gray-950 text-white px-8 py-5 sm:px-12 sm:py-6 rounded-[2rem] font-black text-lg sm:text-xl hover:bg-black transition-all active:scale-95 flex items-center gap-4 shadow-xl group relative overflow-hidden"
                  id="analyze-btn"
                >
                  <div className="absolute inset-x-0 bottom-0 h-1 bg-orange-500 scale-x-0 group-hover:scale-x-100 transition-transform origin-left"></div>
                  <Sparkles size={24} className="text-orange-400 group-hover:rotate-12 transition-transform" />
                  <span className="uppercase tracking-[0.1em]">Analyze All</span>
                </button>

                <button
                  onClick={synthesizeBook}
                  className="bg-white text-gray-950 border-2 border-gray-200 px-8 py-5 sm:px-12 sm:py-6 rounded-[2rem] font-black text-lg sm:text-xl hover:border-orange-500 hover:text-orange-600 transition-all active:scale-95 flex items-center gap-4 shadow-xl group"
                  id="synthesize-btn"
                >
                  <BookOpen size={24} className="text-orange-500 group-hover:scale-110 transition-transform" />
                  <span className="uppercase tracking-[0.1em]">Synthesize Book</span>
                </button>
              </motion.div>
            )}

            {(isProcessing || isSynthesizing) && !summary && (
              <div className="flex flex-col items-center gap-10 py-10">
                <div className="relative group">
                  <div className="w-24 h-24 sm:w-32 sm:h-32 border-8 border-orange-100 border-t-orange-500 rounded-full animate-spin"></div>
                  <div className="absolute inset-0 flex items-center justify-center">
                    {isSynthesizing ? <BookOpen size={40} className="text-orange-500 animate-pulse" /> : <BrainCircuit size={40} className="text-orange-500 animate-pulse" />}
                  </div>
                </div>
                <div className="text-center space-y-3">
                  <p className="font-black text-2xl sm:text-4xl text-gray-900 tracking-tight font-display">
                    {isSynthesizing ? "Creating Digital Book..." : "Igniting Insights..."}
                  </p>
                  <p className="text-gray-400 font-bold text-xs sm:text-sm uppercase tracking-[0.25em]">
                    {isSynthesizing ? `Unifying ${files.length} documents into one book` : `Gemini AI is processing your ${files.length} file${files.length > 1 ? 's' : ''}`}
                  </p>
                </div>
              </div>
            )}

            {error && (
              <div className="bg-red-50 text-red-600 p-6 rounded-[2.5rem] border border-red-100 flex items-center gap-5 animate-in slide-in-from-top-4 max-w-xl mx-auto shadow-sm">
                <div className="bg-red-100 p-3 rounded-2xl flex-shrink-0">
                  <X size={28} strokeWidth={3} />
                </div>
                <div>
                  <h4 className="font-black text-xs sm:text-sm uppercase tracking-widest mb-1 leading-none">Analysis Encountered an Issue</h4>
                  <p className="font-bold text-sm sm:text-base opacity-80">{error}</p>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-12 items-start h-full">
            {/* Sidebar/Summary */}
            <motion.div 
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              className="lg:col-span-5 space-y-6 sm:space-y-10"
            >
              <div className="bg-white rounded-[2.5rem] sm:rounded-[3rem] border border-gray-100 shadow-2xl shadow-gray-200/50 flex flex-col h-full sm:max-h-[calc(100vh-16rem)] min-h-[500px] sm:min-h-0 overflow-hidden">
                <div className="p-6 sm:p-8 border-b border-gray-50 flex items-center justify-between bg-gray-50/30">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center shadow-inner">
                      <FileSearch size={24} />
                    </div>
                    <div className="flex flex-col -space-y-0.5">
                      <h3 className="font-black text-sm sm:text-lg text-gray-900 tracking-tight uppercase tracking-wider font-display">Analysis</h3>
                      <p className="text-[10px] font-black text-orange-600 uppercase tracking-widest">{selectedLanguage}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={saveCurrentAnalysis}
                      disabled={isSavingAnalysis || files.length === 0}
                      className="p-3 sm:p-4 bg-white hover:bg-orange-50 rounded-2xl transition-all text-gray-400 hover:text-orange-600 border border-gray-100 active:scale-95 shadow-sm flex items-center justify-center disabled:opacity-50"
                      title="Save filenames, summary and extracted tasks to your Firebase library"
                    >
                      {isSavingAnalysis ? (
                        <Loader2 size={20} className="animate-spin text-orange-600" />
                      ) : (
                        <Bookmark size={20} className={cn(currentUser ? "text-orange-600 fill-orange-50" : "text-gray-400")} />
                      )}
                    </button>
                    <button 
                      onClick={downloadAsText}
                      className="p-3 sm:p-4 bg-white hover:bg-orange-50 rounded-2xl transition-all text-gray-400 hover:text-orange-600 border border-gray-100 active:scale-95 shadow-sm"
                      title="Download as Text"
                    >
                      <Download size={20} />
                    </button>
                    <button 
                      onClick={printSummary}
                      className="p-3 sm:p-4 bg-white hover:bg-orange-50 rounded-2xl transition-all text-gray-400 hover:text-orange-600 border border-gray-100 active:scale-95 shadow-sm"
                      title="Print / Save as PDF"
                    >
                      <Printer size={20} />
                    </button>
                    <button 
                      onClick={() => copyToClipboard(summary)}
                      className="p-3 sm:p-4 bg-white hover:bg-orange-50 rounded-2xl transition-all text-gray-400 hover:text-orange-600 border border-gray-100 active:scale-95 shadow-sm"
                      title="Copy Summary"
                    >
                      {copied ? <ClipboardCheck size={20} className="text-green-500" /> : <Copy size={20} />}
                    </button>
                  </div>
                </div>
                
                <div className="flex-1 overflow-y-auto p-6 sm:p-10 scrollbar-hide">
                  <div className="markdown-body">
                    <Markdown skipHtml disallowedElements={["img", "a"]} unwrapDisallowed>{summary}</Markdown>
                  </div>
                </div>

                <div className="p-6 sm:p-8 border-t border-gray-50 bg-gray-50/50 flex flex-col gap-4">
                    <div className="grid grid-cols-2 gap-4">
                      <button 
                        onClick={extractActionItems}
                        disabled={isExtractingAction || files.length === 0}
                        className="flex items-center justify-center gap-2 bg-white text-gray-950 font-black py-4 px-4 sm:px-6 rounded-2xl border border-gray-200 hover:border-orange-500/30 hover:text-orange-600 transition-all text-xs sm:text-sm shadow-sm active:scale-95 disabled:opacity-50 group uppercase tracking-widest"
                      >
                        {isExtractingAction ? <Loader2 size={18} className="animate-spin" /> : <Zap size={18} className="text-orange-500 group-hover:animate-bounce" />}
                        Tasks
                      </button>
                      <button 
                        onClick={reset}
                        className="flex items-center justify-center gap-2 bg-white text-gray-950 font-black py-4 px-4 sm:px-6 rounded-2xl border border-gray-200 hover:border-red-200 hover:text-red-600 transition-all text-xs sm:text-sm shadow-sm active:scale-95 uppercase tracking-widest"
                      >
                        <X size={18} strokeWidth={3} />
                        Reset
                      </button>
                    </div>
                    <button 
                      onClick={synthesizeBook}
                      disabled={isSynthesizing || files.length === 0}
                      className="w-full flex items-center justify-center gap-3 bg-gray-950 text-white font-black py-4 px-6 rounded-2xl hover:bg-black transition-all text-xs sm:text-sm shadow-xl active:scale-95 disabled:opacity-50 uppercase tracking-widest"
                    >
                      {isSynthesizing ? <Loader2 size={18} className="animate-spin" /> : <BookOpen size={18} className="text-orange-400" />}
                      Synthesize Digital Book
                    </button>
                </div>
              </div>

              <div className="bg-gray-950 text-white rounded-[2.5rem] p-8 flex gap-6 shadow-2xl shadow-gray-200 relative overflow-hidden group">
                 <div className="absolute inset-0 bg-gradient-to-br from-orange-600/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"></div>
                 <div className="w-14 h-14 rounded-2xl bg-orange-600 text-white flex-shrink-0 flex items-center justify-center shadow-xl relative z-10 animate-in zoom-in duration-500">
                    <HelpCircle size={28} />
                 </div>
                 <div className="relative z-10">
                    <h4 className="font-black text-sm sm:text-base uppercase tracking-[0.2em] mb-2 flex items-center gap-2 opacity-90">
                       Neural Engine
                       <div className="flex gap-0.5">
                          {[1,2,3].map(i => <div key={i} className="w-1 h-1 bg-orange-500 rounded-full animate-pulse" style={{ animationDelay: `${i * 0.2}s` }}></div>)}
                       </div>
                    </h4>
                    <p className="text-xs sm:text-sm text-gray-400 leading-relaxed font-bold">
                       Our vision engine extracted complex layers with {selectedTone} precision. Ask anything below.
                    </p>
                 </div>
              </div>
            </motion.div>

            {/* Chat Area */}
            <motion.div 
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              className="lg:col-span-7 flex flex-col h-full min-h-[600px] sm:max-h-[calc(100vh-16rem)] sm:min-h-0"
            >
              <div className="flex-1 bg-white rounded-[2.5rem] sm:rounded-[3rem] border border-gray-100 shadow-2xl shadow-gray-200/40 flex flex-col overflow-hidden">
                <div className="flex-1 overflow-y-auto p-6 sm:p-12 space-y-10 scrollbar-hide">
                  <AnimatePresence initial={false}>
                    {chatMessages.map((msg, idx) => (
                      <motion.div
                        key={idx}
                        initial={{ opacity: 0, y: 15, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        className={cn(
                          "flex w-full gap-4 sm:gap-6",
                          msg.role === 'user' ? "flex-row-reverse" : "flex-row"
                        )}
                      >
                        <div className={cn(
                          "w-10 h-10 sm:w-12 sm:h-12 rounded-[1.25rem] flex-shrink-0 flex items-center justify-center shadow-md border animate-in zoom-in duration-300",
                          msg.role === 'user' ? "bg-gray-100 border-gray-100 text-gray-500" : "bg-orange-50 border-orange-100 text-orange-600"
                        )}>
                          {msg.role === 'user' ? <MessageCircle size={20} /> : <BrainCircuit size={20} />}
                        </div>
                        <div className={cn(
                          "max-w-[85%] rounded-[2rem] p-6 sm:p-8 shadow-sm border leading-relaxed",
                          msg.role === 'user' 
                            ? "bg-gray-950 text-white rounded-tr-none border-gray-900" 
                            : "bg-gray-50 text-gray-800 rounded-tl-none border-gray-100"
                        )}>
                          <div className="markdown-body text-sm sm:text-lg">
                            <Markdown skipHtml disallowedElements={["img", "a"]} unwrapDisallowed>{msg.content}</Markdown>
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  
                  {isProcessing && (
                    <motion.div 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="flex justify-start items-start gap-4 sm:gap-6"
                    >
                      <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-[1.25rem] bg-orange-100 text-orange-600 flex items-center justify-center shadow-md border border-orange-100">
                        <BrainCircuit size={20} className="animate-pulse" />
                      </div>
                      <div className="bg-gray-50 rounded-[2rem] rounded-tl-none p-6 flex items-center gap-5 text-gray-400 border border-gray-100 shadow-sm min-w-[250px]">
                        <div className="flex gap-2">
                          <div className="w-2 h-2 bg-orange-500 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                          <div className="w-2 h-2 bg-orange-500 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                          <div className="w-2 h-2 bg-orange-500 rounded-full animate-bounce"></div>
                        </div>
                        <span className="text-[10px] font-black uppercase tracking-[0.3em] text-orange-600">Deep Reasoning...</span>
                      </div>
                    </motion.div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                <div className="p-5 sm:p-8 bg-gray-50/50 border-t border-gray-100">
                  <form 
                    onSubmit={handleSendMessage}
                    className="flex items-center gap-3 sm:gap-4 bg-white rounded-3xl p-1.5 sm:p-2 shadow-2xl shadow-gray-200/50 border border-gray-200 focus-within:border-orange-500/50 transition-all focus-within:ring-4 focus-within:ring-orange-50"
                  >
                    <input
                      type="text"
                      className="flex-1 bg-transparent px-6 sm:px-8 py-5 outline-none text-gray-900 placeholder:text-gray-400 text-sm sm:text-lg font-bold"
                      maxLength={MAX_QUESTION_LENGTH}
                      disabled={files.length === 0}
                      placeholder={files.length ? `Ask me anything in ${selectedLanguage}...` : "Upload the originals to ask questions"}
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      id="chat-input"
                    />
                    <button
                      type="submit"
                      disabled={!files.length || !inputValue.trim() || isProcessing}
                      className="bg-orange-600 text-white w-14 h-14 sm:w-20 sm:h-20 rounded-[1.5rem] sm:rounded-[2rem] hover:bg-orange-700 disabled:bg-gray-200 disabled:text-gray-400 transition-all flex items-center justify-center shadow-2xl shadow-orange-200 active:scale-90 group"
                      id="send-btn"
                    >
                      {isProcessing ? <Loader2 size={32} className="animate-spin" /> : <Send size={32} strokeWidth={2.5} className="group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform" />}
                    </button>
                  </form>
                </div>
              </div>
              <div className="bg-gray-950 py-5 px-10 rounded-b-[2rem] text-white text-[9px] sm:text-[11px] font-black uppercase tracking-[0.3em] flex items-center justify-between border-t border-white/5 shadow-2xl">
                <span className="flex items-center gap-3">
                  <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse shadow-[0_0_12px_rgba(34,197,94,0.8)]"></div>
                  Quantum Analysis Active
                </span>
                <span className="opacity-40">{selectedTone} Engine</span>
              </div>
            </motion.div>
          </div>
        )}
      </main>
      
      {/* Footer Info */}
      {!summary && (
        <footer className="w-full py-16 px-6 bg-white border-t border-gray-50 mt-10">
          <div className="max-w-7xl mx-auto space-y-16">
            {/* Tech Stack Marquee */}
            <div className="space-y-4">
              <p className="text-center text-[10px] font-black text-gray-400 uppercase tracking-[0.3em]">Built with Industry-Leading Tech</p>
              <div className="flex flex-wrap justify-center items-center gap-6 sm:gap-12 opacity-40 grayscale hover:grayscale-0 transition-all duration-700">
                <div className="flex items-center gap-2 font-black text-xl tracking-tighter italic">REACT 18</div>
                <div className="flex items-center gap-2 font-black text-xl tracking-tighter italic text-orange-600">GEMINI AI</div>
                <div className="flex items-center gap-2 font-black text-xl tracking-tighter italic">TYPESCRIPT</div>
                <div className="flex items-center gap-2 font-black text-xl tracking-tighter italic">TAILWIND</div>
                <div className="flex items-center gap-2 font-black text-xl tracking-tighter italic">EXPRESS</div>
              </div>
            </div>

            <div className="flex flex-col md:flex-row items-center justify-between gap-12">
              <div className="space-y-6 text-center md:text-left">
                <div className="flex items-center justify-center md:justify-start gap-3">
                    <div className="w-8 h-8 bg-orange-600 rounded-lg flex items-center justify-center text-white shadow-lg">
                      <BrainCircuit size={18} />
                    </div>
                    <span className="font-black text-2xl tracking-tighter font-display uppercase italic">DocuMind</span>
                </div>
                <div className="space-y-2">
                  <p className="text-gray-400 text-[10px] font-black tracking-[0.3em] uppercase flex items-center gap-3 justify-center md:justify-start">
                    <CheckCircle2 size={12} className="text-orange-500" />
                    Documents processed by Google Gemini
                  </p>
                  <p className="text-[10px] text-gray-300 font-bold max-w-xs leading-relaxed uppercase tracking-widest hidden md:block">
                    Full-stack document intelligence platform developed as a showcase for AI-powered productivity.
                  </p>
                </div>
              </div>
              
              <div 
                className="flex flex-col sm:flex-row items-center gap-6 bg-[#FAFAF9] border border-gray-200 px-10 py-6 sm:py-8 rounded-[3rem] shadow-xl shadow-gray-200/10"
              >
                <div className="flex flex-col text-center sm:text-right space-y-0.5">
                  <span className="text-[11px] font-black text-gray-400 uppercase tracking-[0.2em]">Optional cloud library</span>
                  <span className="text-lg font-black text-gray-900 font-display">Saves filenames, summaries and tasks</span>
                </div>
                <div className="w-16 h-16 rounded-[1.5rem] bg-white border border-gray-200 flex items-center justify-center shadow-lg text-emerald-600">
                  <ShieldCheck size={32} className="text-emerald-500 animate-pulse" />
                </div>
              </div>
            </div>

            <div className="pt-10 border-t border-gray-100 text-center">
              <div className="flex justify-center gap-4 mb-4">
                  {[1,2,3,4,5].map(i => <div key={i} className="w-1.5 h-1.5 bg-orange-200 rounded-full animate-pulse" style={{ animationDelay: `${i * 0.2}s` }}></div>)}
              </div>
              <p className="text-[11px] font-black text-gray-300 uppercase tracking-[0.5em]">
                DocuMind • Document analysis
              </p>
            </div>
          </div>
        </footer>
      )}

      {/* Cloud Library Sidebar Panel */}
      <AnimatePresence>
        {showLibrary && (
          <div className="fixed inset-0 z-50 flex justify-end bg-gray-900/40 backdrop-blur-md animate-in fade-in duration-300">
            {/* Backdrop toggle */}
            <div className="absolute inset-0" onClick={() => setShowLibrary(false)}></div>
            
            <div className="bg-[#FDFCFB] w-full max-w-lg h-full border-l border-gray-100 shadow-2xl relative z-10 flex flex-col p-6 sm:p-10 animate-in slide-in-from-right duration-300">
              <div className="absolute top-0 left-0 w-32 h-32 bg-orange-50/50 -ml-16 -mt-16 rounded-full blur-2xl"></div>
              
              {/* Header */}
              <div className="flex items-center justify-between pb-6 border-b border-gray-150 relative z-10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-orange-100 rounded-xl flex items-center justify-center text-orange-600 shadow-inner">
                    <FolderOpen size={20} />
                  </div>
                  <div>
                    <h3 className="font-black text-lg text-gray-900 font-display uppercase tracking-wider">Cloud Library</h3>
                    <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest leading-none mt-1">{savedAnalyses.length} Analyses Saved</p>
                  </div>
                </div>
                <button 
                  onClick={() => setShowLibrary(false)}
                  className="p-2 hover:bg-gray-100 rounded-xl text-gray-400 hover:text-gray-600"
                >
                  <X size={18} strokeWidth={3} />
                </button>
              </div>

              {/* Content */}
              <div className="flex-1 overflow-y-auto py-6 space-y-4 scrollbar-hide relative z-10">
                {savedAnalyses.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-4">
                    <div className="w-16 h-16 bg-gray-50 border border-gray-200 rounded-2xl flex items-center justify-center text-gray-400 shadow-sm">
                      <Bookmark size={24} />
                    </div>
                    <div className="space-y-1">
                      <h4 className="font-extrabold text-sm text-gray-900 uppercase tracking-wider">Your Library is Empty</h4>
                      <p className="text-xs text-gray-400 max-w-xs leading-relaxed font-bold">
                        Analyze and synthesize documents, then archive them in the cloud using the save button next to your summary panel.
                      </p>
                    </div>
                  </div>
                ) : (
                  savedAnalyses.map((item) => (
                    <div 
                      key={item.id}
                      className="bg-white border border-gray-200 p-5 rounded-2xl shadow-sm hover:shadow-lg hover:border-orange-200 transition-all flex flex-col justify-between gap-4 group/item"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-4">
                          <div className="font-black text-xs text-gray-400 uppercase tracking-widest">
                            {(item.createdAt instanceof Timestamp ? item.createdAt.toDate() : new Date(item.createdAt)).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                          </div>
                          
                          <button 
                            onClick={() => {
                              if (confirm("Are you sure you want to delete this saved analysis?")) {
                                deleteSavedAnalysis(item.id);
                              }
                            }}
                            className="p-1 hover:bg-red-50 text-gray-300 hover:text-red-650 rounded-lg transition-colors"
                            title="Delete Saved Analysis"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                        
                        <h4 className="font-black text-sm text-gray-900 group-hover/item:text-orange-600 transition-colors line-clamp-2">
                          {item.filenames.join(", ")}
                        </h4>
                        
                        <p className="text-xs text-gray-500 line-clamp-3 font-semibold leading-relaxed font-sans">
                          {item.summary.replace(/[#*`_]/g, '')}
                        </p>
                      </div>
                      
                      <button 
                        onClick={() => loadSavedAnalysis(item)}
                        className="w-full bg-gray-50 text-gray-950 font-black py-2.5 rounded-xl border border-gray-200 hover:bg-orange-600 hover:text-white hover:border-orange-600 transition-all text-xs uppercase tracking-widest text-center"
                      >
                        Load Analysis Context
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Auth Setup Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-md animate-in fade-in duration-300">
          <div className="bg-white rounded-[2.5rem] w-full max-w-md border border-gray-100 shadow-2xl p-8 sm:p-10 relative overflow-hidden flex flex-col gap-6 animate-in zoom-in duration-350">
            <div className="absolute top-0 right-0 w-32 h-32 bg-orange-50/50 -mr-16 -mt-16 rounded-full blur-2xl"></div>
            
            {/* Header */}
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                <div className="w-8 h-8 bg-orange-600 rounded-lg flex items-center justify-center text-white shadow-md mb-2">
                  <BrainCircuit size={18} />
                </div>
                <h3 className="font-black text-xl sm:text-2xl text-gray-900 font-display uppercase tracking-tight leading-none">
                  {authMode === 'login' && "Sign In"}
                  {authMode === 'signup' && "Create Account"}
                </h3>
                <p className="text-xs text-gray-400 font-medium font-sans mt-1">
                  {authMode === 'login' && "Access your personalized document library"}
                  {authMode === 'signup' && "Verify your email to analyze and save documents."}
                </p>
              </div>
              <button 
                disabled={authLoading}
                onClick={closeAuth}
                className="p-2 hover:bg-gray-100 rounded-xl text-gray-400 hover:text-gray-600 outline-none"
              >
                <X size={18} strokeWidth={3} />
              </button>
            </div>

            {authError && (
              <div className="bg-red-50 text-red-600 text-xs p-4 rounded-xl border border-red-100 font-bold leading-relaxed flex items-center gap-3 font-sans">
                <ShieldAlert size={16} className="flex-shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            {verificationSent && (
              <p role="status" className="text-sm text-green-800">
                Check your inbox and follow the verification link. Then sign in again.
              </p>
            )}

              <form onSubmit={handleEmail} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-wider">Email Address</label>
                  <input 
                    type="email" 
                    required
                    placeholder="name@example.com"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 font-bold text-gray-900 placeholder:text-gray-400 text-sm focus:border-orange-500 focus:bg-white outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-wider">Password</label>
                  <input 
                    type="password" 
                    required
                    minLength={6}
                    autoComplete={authMode === "signup" ? "new-password" : "current-password"}
                    placeholder={authMode === "signup" ? "6 or more characters" : "Password"}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 font-bold text-gray-900 placeholder:text-gray-400 text-sm focus:border-orange-500 focus:bg-white outline-none"
                  />
                </div>
                <button 
                  type="submit"
                  disabled={authLoading}
                  className="w-full bg-orange-600 text-white py-3.5 rounded-xl font-black text-sm uppercase tracking-wider hover:bg-orange-700 transition-all disabled:opacity-50 active:scale-95 shadow-md flex items-center justify-center gap-2"
                >
                  {authLoading ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />}
                  {authMode === "login" ? "Sign In with Email" : "Create Account & Send Link"}
                </button>
              </form>
              <div className="space-y-4">
                <div className="relative">
                  <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-gray-200"></div></div>
                  <div className="relative flex justify-center text-[10px] uppercase font-black tracking-widest text-gray-400"><span className="bg-white px-3">or connect instantly</span></div>
                </div>
                
                <button 
                  onClick={handleGoogleSignIn}
                  disabled={authLoading}
                  className="w-full border border-gray-200 bg-white hover:bg-gray-50 text-gray-800 font-bold py-3.5 rounded-xl hover:border-gray-300 transition-all text-sm active:scale-95 shadow-sm flex items-center justify-center gap-3 outline-none"
                >
                  <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24">
                    <path fill="#EA4335" d="M12 5.04c1.66 0 3.2.57 4.38 1.69l3.27-3.27C17.67 1.47 15.02.75 12 .75 7.23.75 3.19 3.5 1.24 7.52l3.83 2.97C5.97 7.42 8.76 5.04 12 5.04z" />
                    <path fill="#4285F4" d="M23.49 12.27c0-.81-.07-1.59-.2-2.34H12v4.44h6.46c-.28 1.47-1.11 2.72-2.36 3.56l3.66 2.84c2.14-1.97 3.37-4.87 3.37-8.5z" />
                    <path fill="#FBBC05" d="M5.07 14.51c-.24-.71-.38-1.47-.38-2.26s.14-1.55.38-2.26L1.24 7.02C.45 8.61 0 10.39 0 12.25s.45 3.64 1.24 5.23l3.83-2.97z" />
                    <path fill="#34A853" d="M12 23.25c3.24 0 5.97-1.07 7.96-2.91l-3.66-2.84c-1.01.68-2.31 1.09-3.9 1.09-3.24 0-6.03-2.38-7.01-5.45l-3.83 2.97c1.95 4.02 5.99 6.77 10.76 6.77z" />
                  </svg>
                  Continue with Google
                </button>
              </div>
              <div className="text-center text-xs">
                {authMode === 'login' ? (
                  <p className="text-gray-400 font-medium">
                    Don't have an email login yet?{" "}
                    <button disabled={authLoading} onClick={() => { setAuthMode('signup'); setPasswordInput(""); setAuthError(null); setVerificationSent(false); }} className="text-orange-600 hover:text-orange-700 font-extra-bold underline uppercase tracking-wider text-[10px]">
                      Create Account
                    </button>
                  </p>
                ) : (
                  <p className="text-gray-400 font-medium">
                    Already registered using email?{" "}
                    <button disabled={authLoading} onClick={() => { setAuthMode('login'); setPasswordInput(""); setAuthError(null); }} className="text-orange-600 hover:text-orange-700 font-extra-bold underline uppercase tracking-wider text-[10px]">
                      Sign In
                    </button>
                  </p>
                )}
              </div>
          </div>
        </div>
      )}
    </div>
  );
}

