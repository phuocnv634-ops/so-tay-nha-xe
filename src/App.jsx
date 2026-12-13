import React, { useState, useEffect, useMemo, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  setDoc,
  onSnapshot,
  serverTimestamp
} from 'firebase/firestore';
import {
  Truck,
  Phone,
  MapPin,
  Navigation,
  FileText,
  Search,
  Plus,
  Sparkles,
  Image as ImageIcon,
  ClipboardPaste,
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Trash2,
  Copy,
  Check,
  Download,
  Upload,
  Users,
  Lock,
  Unlock,
  Share2,
  Smartphone,
  QrCode,
  X,
  RefreshCw,
  Filter,
  MessageCircle,
  ExternalLink,
  UserCheck
} from 'lucide-react';

// ============================================================================
// 1. CẤU HÌNH FIREBASE & GEMINI API (THAY BẰNG KEY DỰ ÁN CỦA BẠN KHI DEPLOY).
// ============================================================================
const firebaseConfig = {
  apiKey: import.meta.env?.VITE_FIREBASE_API_KEY || "AIzaSyDg1ugjUTdMl-wWFCA2lFnn4I-LdVVjDcU",
  authDomain: import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN || "sotayvantai.firebaseapp.com",
  projectId: import.meta.env?.VITE_FIREBASE_PROJECT_ID || "sotayvantai",
  storageBucket: import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET || "sotayvantai.firebasestorage.app",
  messagingSenderId: import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID || "768668176245",
  appId: import.meta.env?.VITE_FIREBASE_APP_ID || "1:768668176245:web:3eebd69bb08dc70d7ecd3c"
};

// Tùy chọn: Điền Gemini API Key nếu muốn dùng tính năng AI bóc tách text & đọc ảnh OCR
const GEMINI_API_KEY = import.meta.env?.VITE_GEMINI_API_KEY || "";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const COLLECTION_NAME = 'transport_carriers';
const SETTINGS_DOC = doc(db, 'app_settings', 'group_security');

// ============================================================================
// 2. HÀM TIỆN ÍCH CHUẨN HÓA DỮ LIỆU & TÌM KIẾM
// ============================================================================
const removeVietnameseTones = (str = '') => {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
};

const normalizePhone = (phone = '') => {
  let digits = String(phone).replace(/\D/g, '');
  if (digits.startsWith('84') && digits.length >= 11) {
    digits = '0' + digits.slice(2);
  }
  return digits;
};

const formatPhoneDisplay = (phone = '') => {
  const clean = normalizePhone(phone);
  if (clean.length === 10) {
    return `${clean.slice(0, 4)} ${clean.slice(4, 7)} ${clean.slice(7)}`;
  }
  if (clean.length === 11) {
    return `${clean.slice(0, 4)} ${clean.slice(4, 7)} ${clean.slice(7)}`;
  }
  return phone;
};

// Tự động tạo icon PWA PNG từ Canvas để hỗ trợ ghim màn hình chính
const generateAppIconDataUrl = (size = 512) => {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#1d4ed8');
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, size * 0.22);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.round(size * 0.42)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🚚', size / 2, size * 0.46);

  ctx.fillStyle = '#93c5fd';
  ctx.font = `bold ${Math.round(size * 0.11)}px sans-serif`;
  ctx.fillText('NHÀ XE', size / 2, size * 0.8);

  return canvas.toDataURL('image/png');
};

// ============================================================================
// 3. COMPONENT CHÍNH
// ============================================================================
export default function App() {
  // --- Auth & Sync State ---
  const [user, setUser] = useState(null);
  const [carriers, setCarriers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState('');

  // --- User Identity (Tên người cập nhật lưu trên thiết bị) ---
  const [operatorName, setOperatorName] = useState(() => {
    return localStorage.getItem('tm_operator_name') || '';
  });
  const [showOperatorModal, setShowOperatorModal] = useState(false);

  // --- PIN Bảo vệ nhóm ---
  const [groupPin, setGroupPin] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(true);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [showPinModal, setShowPinModal] = useState(false);
  const [newPinValue, setNewPinValue] = useState('');

  // --- Form & Chế độ nhập ---
  const [activeTab, setActiveTab] = useState('list'); // 'list' | 'form'
  const [inputMode, setInputMode] = useState('manual'); // 'manual' | 'text' | 'image'
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    route: '',
    origin: '',
    note: ''
  });

  // --- AI & Paste ---
  const [rawText, setRawText] = useState('');
  const [imagePreview, setImagePreview] = useState(null);
  const [imageBase64, setImageBase64] = useState(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [aiMessage, setAiMessage] = useState('');

  // --- Tìm kiếm & Lọc ---
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDuplicateOnly, setFilterDuplicateOnly] = useState(false);
  const [selectedOriginFilter, setSelectedOriginFilter] = useState('');

  // --- Modals & UI Helpers ---
  const [showShareModal, setShowShareModal] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [copiedShareText, setCopiedShareText] = useState(false);
  const [toast, setToast] = useState(null);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const fileInputRef = useRef(null);
  const excelInputRef = useRef(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ==========================================================================
  // 4. CẤU HÌNH PWA MANIFEST & ICON ĐỘNG
  // ==========================================================================
  useEffect(() => {
    try {
      const icon192 = generateAppIconDataUrl(192);
      const icon512 = generateAppIconDataUrl(512);

      let appleIcon = document.querySelector("link[rel='apple-touch-icon']");
      if (!appleIcon) {
        appleIcon = document.createElement('link');
        appleIcon.rel = 'apple-touch-icon';
        document.head.appendChild(appleIcon);
      }
      appleIcon.href = icon192;

      const manifest = {
        name: 'Sổ Tay Nhà Xe Vận Tải',
        short_name: 'Nhà Xe',
        start_url: window.location.origin + window.location.pathname,
        display: 'standalone',
        background_color: '#f8fafc',
        theme_color: '#1d4ed8',
        icons: [
          { src: icon192, sizes: '192x192', type: 'image/png' },
          { src: icon512, sizes: '512x512', type: 'image/png' }
        ]
      };

      const blob = new Blob([JSON.stringify(manifest)], { type: 'application/json' });
      const manifestUrl = URL.createObjectURL(blob);
      let manifestLink = document.querySelector("link[rel='manifest']");
      if (!manifestLink) {
        manifestLink = document.createElement('link');
        manifestLink.rel = 'manifest';
        document.head.appendChild(manifestLink);
      }
      manifestLink.href = manifestUrl;
    } catch (e) {
      console.warn('PWA setup warning:', e);
    }

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  // ==========================================================================
  // 5. KẾT NỐI FIREBASE & ĐỒNG BỘ THỜI GIAN THỰC
  // ==========================================================================
  useEffect(() => {
    signInAnonymously(auth).catch((err) => {
      console.error('Auth error:', err);
      setSyncError('Chưa kết nối được Firebase. Hãy kiểm tra lại firebaseConfig.');
      setLoading(false);
    });

    const unsubAuth = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!user) return;

    // Lắng nghe cấu hình PIN nhóm
    const unsubSettings = onSnapshot(
      SETTINGS_DOC,
      (snap) => {
        if (snap.exists()) {
          const pin = snap.data()?.pin || '';
          setGroupPin(pin);
          const savedSessionPin = sessionStorage.getItem('tm_unlocked_pin');
          if (pin && savedSessionPin !== pin) {
            setIsUnlocked(false);
          } else {
            setIsUnlocked(true);
          }
        } else {
          setGroupPin('');
          setIsUnlocked(true);
        }
      },
      (err) => console.warn('Settings sync error:', err)
    );

    // Lắng nghe danh sách nhà xe thời gian thực
    const unsubCarriers = onSnapshot(
      collection(db, COLLECTION_NAME),
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data()
        }));
        list.sort((a, b) => {
          const tA = a.updatedAt?.seconds || a.createdAt?.seconds || 0;
          const tB = b.updatedAt?.seconds || b.createdAt?.seconds || 0;
          return tB - tA;
        });
        setCarriers(list);
        setLoading(false);
        setSyncError('');
      },
      (err) => {
        console.error('Firestore error:', err);
        setSyncError('Không thể tải dữ liệu từ Firestore. Kiểm tra Security Rules hoặc mạng.');
        setLoading(false);
      }
    );

    return () => {
      unsubSettings();
      unsubCarriers();
    };
  }, [user]);

  // ==========================================================================
  // 6. BẮT SỰ KIỆN DÁN ẢNH TOÀN TRANG (CTRL + V)
  // ==========================================================================
  useEffect(() => {
    const handleGlobalPaste = (e) => {
      if (!isUnlocked) return;
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            setActiveTab('form');
            setInputMode('image');
            processImageFile(file);
            showToast('Đã nhận ảnh từ bộ nhớ tạm (Ctrl+V)!', 'info');
          }
          break;
        }
      }
    };
    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [isUnlocked]);

  // ==========================================================================
  // 7. GỢI Ý NHẬP LIỆU & PHÁT HIỆN TRÙNG LẶP SĐT
  // ==========================================================================
  const suggestions = useMemo(() => {
    const names = new Set();
    const routes = new Set();
    const origins = new Set();
    carriers.forEach((c) => {
      if (c.name) names.add(c.name.trim());
      if (c.route) routes.add(c.route.trim());
      if (c.origin) origins.add(c.origin.trim());
    });
    return {
      names: Array.from(names).slice(0, 50),
      routes: Array.from(routes).slice(0, 50),
      origins: Array.from(origins).slice(0, 50)
    };
  }, [carriers]);

  // Kiểm tra SĐT đang nhập có trùng với nhà xe nào khác không
  const duplicateMatch = useMemo(() => {
    const cleanInput = normalizePhone(formData.phone);
    if (cleanInput.length < 7) return null;
    return (
      carriers.find(
        (c) => c.id !== editingId && normalizePhone(c.phone) === cleanInput
      ) || null
    );
  }, [formData.phone, carriers, editingId]);

  // Thống kê các số điện thoại bị trùng trong toàn bộ danh sách
  const duplicatePhoneSet = useMemo(() => {
    const counts = {};
    carriers.forEach((c) => {
      const p = normalizePhone(c.phone);
      if (p) counts[p] = (counts[p] || 0) + 1;
    });
    const dupes = new Set();
    Object.entries(counts).forEach(([p, count]) => {
      if (count > 1) dupes.add(p);
    });
    return dupes;
  }, [carriers]);

  // Lọc danh sách theo từ khóa tìm kiếm toàn văn
  const filteredCarriers = useMemo(() => {
    const q = removeVietnameseTones(searchQuery);
    const qDigits = searchQuery.replace(/\D/g, '');

    return carriers.filter((item) => {
      if (filterDuplicateOnly) {
        const p = normalizePhone(item.phone);
        if (!duplicatePhoneSet.has(p)) return false;
      }
      if (selectedOriginFilter && item.origin !== selectedOriginFilter) {
        return false;
      }
      if (!q && !qDigits) return true;

      const haystack = removeVietnameseTones(
        `${item.name || ''} ${item.phone || ''} ${item.route || ''} ${item.origin || ''} ${item.note || ''}`
      );
      const phoneClean = normalizePhone(item.phone || '');

      const matchText = q ? haystack.includes(q) : false;
      const matchDigits = qDigits.length >= 3 ? phoneClean.includes(qDigits) : false;
      return matchText || matchDigits;
    });
  }, [carriers, searchQuery, filterDuplicateOnly, selectedOriginFilter, duplicatePhoneSet]);

  // ==========================================================================
  // 8. XỬ LÝ AI TRÍCH XUẤT TEXT & ẢNH (OCR)
  // ==========================================================================
  const parseLocalTextFallback = (text) => {
    const lines = text
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);

    // Bắt số điện thoại Việt Nam
    const phoneMatch = text.match(/(?:\+?84|0)(?:[\s.-]*\d){8,10}/);
    const phone = phoneMatch ? normalizePhone(phoneMatch[0]) : '';

    let name = '';
    let route = '';
    let origin = '';
    const extraNotes = [];

    lines.forEach((line) => {
      const lower = removeVietnameseTones(line);
      if (lower.startsWith('nha xe') || lower.startsWith('ten') || lower.startsWith('tai xe')) {
        name = line.replace(/^[^:：-]+[:：-]\s*/i, '').trim();
      } else if (lower.startsWith('tuyen') || lower.includes(' -> ') || lower.includes(' - ')) {
        route = line.replace(/^[^:：-]+[:：-]\s*/i, '').trim();
      } else if (lower.startsWith('diem di') || lower.startsWith('xuat phat') || lower.startsWith('ben')) {
        origin = line.replace(/^[^:：-]+[:：-]\s*/i, '').trim();
      } else if (!phoneMatch || !line.includes(phoneMatch[0].trim())) {
        if (!name && line.length < 45) {
          name = line;
        } else {
          extraNotes.push(line);
        }
      }
    });

    return {
      name,
      phone,
      route,
      origin,
      note: extraNotes.join(' | ')
    };
  };

  const extractWithGemini = async ({ textPayload = '', imageBase64Payload = null }) => {
    setIsExtracting(true);
    setAiMessage('');

    if (!GEMINI_API_KEY) {
      if (textPayload) {
        const parsed = parseLocalTextFallback(textPayload);
        setFormData((prev) => ({
          name: parsed.name || prev.name,
          phone: parsed.phone || prev.phone,
          route: parsed.route || prev.route,
          origin: parsed.origin || prev.origin,
          note: parsed.note || prev.note
        }));
        setAiMessage('Đã tách thông tin tự động (chế độ cục bộ). Nhập VITE_GEMINI_API_KEY để bật AI đọc ảnh thông minh.');
      } else {
        setAiMessage('Chưa cấu hình VITE_GEMINI_API_KEY nên chưa thể đọc chữ từ ảnh tự động.');
      }
      setIsExtracting(false);
      return;
    }

    try {
      const prompt = `Trích xuất thông tin nhà xe vận tải từ nội dung sau và trả về DUY NHẤT một JSON object hợp lệ với 5 khóa:
- "name": Tên nhà xe hoặc tên tài xế
- "phone": Số điện thoại liên hệ (viết liền chữ số, ví dụ 0912345678)
- "route": Tuyến đường giao hàng (ví dụ: Hà Nội - Đà Nẵng)
- "origin": Điểm xuất phát / bến bãi / kho nhận hàng
- "note": Ghi chú khác (loại xe, tải trọng, giờ chạy, biển số...)
Nếu trường nào không có thông tin, để chuỗi rỗng "". Không giải thích thêm.`;

      const parts = [{ text: prompt }];
      if (textPayload) {
        parts.push({ text: `Nội dung văn bản:\n${textPayload}` });
      }
      if (imageBase64Payload) {
        const [meta, data] = imageBase64Payload.split(',');
        const mimeType = meta.match(/:(.*?);/)?.[1] || 'image/png';
        parts.push({ inlineData: { mimeType, data } });
      }

const compressSingleImage = (src, maxWidth = 800, quality = 0.7) =>
        new Promise((resolve) => {
          if (!src || typeof src !== 'string') return resolve(null);
          const img = new Image();
          img.onload = () => {
            const scale = img.width > maxWidth ? maxWidth / img.width : 1;
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) return resolve(null);
            ctx.drawImage(img, 0, 0, w, h);
            const jpegDataUrl = canvas.toDataURL('image/jpeg', quality);
            const [, base64] = jpegDataUrl.split(',');
            resolve(base64 ? { mimeType: 'image/jpeg', data: base64 } : null);
          };
          img.onerror = () => resolve(null);
          img.src = src;
        });

      const optimizedParts = [];
      for (const p of parts) {
        if (p?.inlineData?.data) {
          const prefix = `data:${p.inlineData.mimeType || 'image/png'};base64,`;
          const compressed = await compressSingleImage(`${prefix}${p.inlineData.data}`, 800, 0.7);
          optimizedParts.push({
            inlineData: compressed || {
              mimeType: p.inlineData.mimeType || 'image/jpeg',
              data: p.inlineData.data
            }
          });
        } else {
          optimizedParts.push(p);
        }
      }

      const modelsToTry = ['gemini-3.5-flash-lite'];
      let data = null;
      let lastErrorText = '';
      const startedAt = Date.now();
      let scanInterval = null;

      const stopTimer = () => {
        if (scanInterval) {
          clearInterval(scanInterval);
          scanInterval = null;
        }
      };

      scanInterval = setInterval(() => {
        const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
        setAiMessage(`Đang nén ảnh và đọc thông tin nhà xe... (${elapsedSec}s)`);
      }, 500);

      for (const modelName of modelsToTry) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);

        try {
          const attempt = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${GEMINI_API_KEY}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                contents: [{ parts: optimizedParts }],
                generationConfig: {
                  responseMimeType: 'application/json',
                  temperature: 0,
                  maxOutputTokens: 300
                }
              })
            }
          );

          clearTimeout(timer);
          const rawText = await attempt.text();

          if (attempt.ok) {
            data = JSON.parse(rawText);
            break;
          } else {
            console.error(`Gemini error (${modelName} - ${attempt.status}):`, rawText);
            lastErrorText = `${modelName} [HTTP ${attempt.status}]: ${rawText}`;
          }
        } catch (err) {
          clearTimeout(timer);
          const reason = err?.name === 'AbortError' ? 'Quá thời gian chờ (15s)' : err?.message || err;
          console.error(`Gemini fetch error (${modelName}):`, reason);
          lastErrorText = `${modelName}: ${reason}`;
        }
      }

      if (!data) {
        throw new Error(`Không gọi được Gemini API: ${lastErrorText}`);
      }

      // Dừng bộ đếm ngay khi đã nhận được kết quả từ Gemini
      stopTimer();

      const rawOutput = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      const cleanJson = rawOutput
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      const parsed = JSON.parse(cleanJson || '{}');

      setFormData((prev) => ({
        name: parsed.name || prev.name,
        phone: normalizePhone(parsed.phone) || prev.phone,
        route: parsed.route || prev.route,
        origin: parsed.origin || prev.origin,
        note: parsed.note || prev.note
      }));

      const totalSec = ((Date.now() - startedAt) / 1000).toFixed(1);
      setAiMessage(`Đã lấy thông tin thành công (${totalSec}s). Hãy kiểm tra lại trước khi lưu!`);
    } catch (err) {
      stopTimer();
      console.error('AI extract error:', err);
      if (textPayload) {
        const fallback = parseLocalTextFallback(textPayload);
        setFormData((prev) => ({ ...prev, ...fallback }));
      }
      setAiMessage('Không kết nối được AI, đã chuyển sang tách dữ liệu cơ bản.');
    } finally {
      stopTimer();
      setIsExtracting(false);
    }
  };

  const processImageFile = (file) => {
    setAiMessage('Đang nén ảnh và đọc thông tin nhà xe...');
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result;
      setImagePreview(dataUrl);
      setImageBase64(dataUrl);
      extractWithGemini({ imageBase64Payload: dataUrl });
    };
    reader.readAsDataURL(file);
  };

  // ==========================================================================
  // 9. THÊM / CẬP NHẬT / GỘP / XÓA NHÀ XE
  // ==========================================================================
  const handleSaveCarrier = async (e) => {
    e.preventDefault();
    if (!formData.name.trim() && !formData.phone.trim()) {
      showToast('Vui lòng nhập ít nhất Tên nhà xe hoặc Số điện thoại!', 'error');
      return;
    }

    const cleanPhone = normalizePhone(formData.phone);
    const updater = operatorName.trim() || 'Thành viên nhóm';

    try {
      const payload = {
        name: formData.name.trim(),
        phone: cleanPhone || formData.phone.trim(),
        route: formData.route.trim(),
        origin: formData.origin.trim(),
        note: formData.note.trim(),
        updatedBy: updater,
        updatedAt: serverTimestamp()
      };

      if (editingId) {
        await updateDoc(doc(db, COLLECTION_NAME, editingId), payload);
        showToast('Đã cập nhật thông tin nhà xe!');
      } else {
        await addDoc(collection(db, COLLECTION_NAME), {
          ...payload,
          createdAt: serverTimestamp()
        });
        showToast('Đã thêm nhà xe mới & đồng bộ lên đám mây!');
      }

      resetForm();
      setActiveTab('list');
    } catch (err) {
      console.error('Save error:', err);
      showToast('Lỗi khi lưu dữ liệu. Kiểm tra kết nối mạng!', 'error');
    }
  };

  const handleMergeDuplicate = async () => {
    if (!duplicateMatch) return;
    const updater = operatorName.trim() || 'Thành viên nhóm';

    const mergedRoute = [duplicateMatch.route, formData.route]
      .map((s) => (s || '').trim())
      .filter(Boolean)
      .filter((v, idx, arr) => arr.indexOf(v) === idx)
      .join(' | ');

    const mergedOrigin = [duplicateMatch.origin, formData.origin]
      .map((s) => (s || '').trim())
      .filter(Boolean)
      .filter((v, idx, arr) => arr.indexOf(v) === idx)
      .join(' / ');

    const mergedNote = [duplicateMatch.note, formData.note]
      .map((s) => (s || '').trim())
      .filter(Boolean)
      .filter((v, idx, arr) => arr.indexOf(v) === idx)
      .join(' • ');

    try {
      await updateDoc(doc(db, COLLECTION_NAME, duplicateMatch.id), {
        name: duplicateMatch.name || formData.name.trim(),
        route: mergedRoute,
        origin: mergedOrigin,
        note: mergedNote,
        updatedBy: updater,
        updatedAt: serverTimestamp()
      });
      showToast(`Đã gộp tuyến mới vào nhà xe "${duplicateMatch.name}"!`);
      resetForm();
      setActiveTab('list');
    } catch (err) {
      showToast('Lỗi khi gộp dữ liệu!', 'error');
    }
  };

  const handleEditClick = (item) => {
    setEditingId(item.id);
    setFormData({
      name: item.name || '',
      phone: item.phone || '',
      route: item.route || '',
      origin: item.origin || '',
      note: item.note || ''
    });
    setInputMode('manual');
    setActiveTab('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteClick = async (item) => {
    if (!window.confirm(`Xóa nhà xe "${item.name || item.phone}" khỏi danh sách chung?`)) {
      return;
    }
    try {
      await deleteDoc(doc(db, COLLECTION_NAME, item.id));
      showToast('Đã xóa nhà xe khỏi hệ thống.');
    } catch (err) {
      showToast('Không thể xóa bản ghi!', 'error');
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setFormData({ name: '', phone: '', route: '', origin: '', note: '' });
    setRawText('');
    setImagePreview(null);
    setImageBase64(null);
    setAiMessage('');
  };

  // ==========================================================================
  // 10. XUẤT / NHẬP CSV EXCEL & SAO CHÉP ZALO
  // ==========================================================================
  const handleExportCSV = () => {
    const headers = ['Tên nhà xe', 'Số điện thoại', 'Tuyến giao', 'Điểm xuất phát', 'Ghi chú', 'Người cập nhật'];
    const rows = carriers.map((c) => [
      `"${(c.name || '').replace(/"/g, '""')}"`,
      `"${(c.phone || '').replace(/"/g, '""')}"`,
      `"${(c.route || '').replace(/"/g, '""')}"`,
      `"${(c.origin || '').replace(/"/g, '""')}"`,
      `"${(c.note || '').replace(/"/g, '""')}"`,
      `"${(c.updatedBy || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Danh_sach_nha_xe_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã xuất file Excel (CSV) thành công!');
  };

  const handleImportCSV = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (ev) => {
      const text = ev.target?.result || '';
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      if (lines.length < 2) {
        showToast('File CSV trống hoặc không đúng định dạng.', 'error');
        return;
      }

      let importedCount = 0;
      const existingPhones = new Set(carriers.map((c) => normalizePhone(c.phone)));
      const updater = operatorName.trim() || 'Nhập từ Excel';

      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i]
          .split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/)
          .map((col) => col.replace(/^"|"$/g, '').replace(/""/g, '"').trim());

        const [name, phone, route, origin, note] = cols;
        const cleanPhone = normalizePhone(phone);
        if (!name && !cleanPhone) continue;
        if (cleanPhone && existingPhones.has(cleanPhone)) continue;

        await addDoc(collection(db, COLLECTION_NAME), {
          name: name || '',
          phone: cleanPhone || phone || '',
          route: route || '',
          origin: origin || '',
          note: note || '',
          updatedBy: updater,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        if (cleanPhone) existingPhones.add(cleanPhone);
        importedCount++;
      }

      showToast(`Đã nhập mới ${importedCount} nhà xe (tự bỏ qua SĐT trùng)!`);
      e.target.value = '';
    };
    reader.readAsText(file, 'UTF-8');
  };

  const copyCarrierInfo = (item) => {
    const text = [
      `🚚 NHÀ XE: ${item.name || 'Chưa cập nhật'}`,
      `📞 SĐT: ${formatPhoneDisplay(item.phone)}`,
      item.route ? `🛣️ Tuyến: ${item.route}` : '',
      item.origin ? `📍 Điểm đi: ${item.origin}` : '',
      item.note ? `📝 Ghi chú: ${item.note}` : ''
    ]
      .filter(Boolean)
      .join('\n');

    navigator.clipboard.writeText(text);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 2000);
    showToast('Đã sao chép thông tin nhà xe để gửi Zalo!');
  };

  // ==========================================================================
  // 11. CÀI ĐẶT APP & MÃ PIN NHÓM
  // ==========================================================================
  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') setDeferredPrompt(null);
    } else {
      setShowShareModal(true);
    }
  };

  const handleSaveGroupPin = async (e) => {
    e.preventDefault();
    const trimmed = newPinValue.trim();
    try {
      await setDoc(SETTINGS_DOC, {
        pin: trimmed,
        updatedAt: serverTimestamp()
      });
      if (trimmed) {
        sessionStorage.setItem('tm_unlocked_pin', trimmed);
        showToast('Đã bật khóa mã PIN cho toàn nhóm!');
      } else {
        sessionStorage.removeItem('tm_unlocked_pin');
        showToast('Đã tắt khóa mã PIN.');
      }
      setShowPinModal(false);
    } catch (err) {
      showToast('Lỗi khi cập nhật mã PIN!', 'error');
    }
  };

  // Mã dự phòng của riêng quản trị viên (dùng khi quên mã PIN nhóm)
  const MASTER_PIN = import.meta.env.VITE_MASTER_PIN || '13579';

  const handleUnlockSubmit = (e) => {
    e.preventDefault();
    const enteredPin = pinInput.trim();

    if (enteredPin === groupPin) {
      sessionStorage.setItem('tm_unlocked_pin', groupPin);
      setIsUnlocked(true);
      setPinError('');
    } else if (MASTER_PIN && enteredPin === MASTER_PIN) {
      sessionStorage.setItem('tm_unlocked_pin', groupPin);
      setIsUnlocked(true);
      setPinError('');
      showToast('Đã mở khóa bằng mã dự phòng! Hãy vào mục Mã PIN để đặt lại mã mới.');
    } else {
      setPinError('Mã PIN không đúng. Vui lòng hỏi quản lý nhóm!');
    }
  };

  const currentAppUrl = typeof window !== 'undefined' ? window.location.href : '';
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(
    currentAppUrl
  )}`;

  const zaloGuideMessage = `🚚 APP SỔ TAY NHÀ XE VẬN TẢI (DÙNG CHUNG CẢ NHÓM)\n\n🔗 Link truy cập: ${currentAppUrl}\n${
    groupPin ? `🔑 Mã PIN mở khóa: ${groupPin}\n` : ''
  }\n📲 Hướng dẫn cài icon ra màn hình điện thoại:\n- iPhone: Mở link bằng Safari -> Bấm nút Chia sẻ (ô vuông mũi tên lên) -> Chọn "Thêm vào Màn hình chính".\n- Android: Mở link bằng Chrome -> Bấm dấu 3 chấm góc phải -> Chọn "Cài đặt ứng dụng" / "Thêm vào Màn hình chính".`;

  // ==========================================================================
  // 12. MÀN HÌNH KHÓA MÃ PIN (NẾU NHÓM ĐÃ BẬT)
  // ==========================================================================
  if (!isUnlocked) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 text-center">
          <div className="w-14 h-14 bg-blue-100 text-blue-700 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Lock className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-800">Sổ Tay Nhà Xe Vận Tải</h1>
          <p className="text-sm text-slate-500 mt-1 mb-5">
            Ứng dụng nội bộ nhóm. Nhập mã PIN để truy cập danh sách nhà xe.
          </p>
          <form onSubmit={handleUnlockSubmit} className="space-y-3">
            <input
              type="password"
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Nhập mã PIN nhóm..."
              className="w-full text-center text-xl tracking-widest font-bold px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-600 outline-none"
              autoFocus
            />
            {pinError && <p className="text-xs text-red-600 font-medium">{pinError}</p>}
            <button
              type="submit"
              className="w-full py-3 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-xl transition"
            >
              Mở khóa dữ liệu
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // 13. GIAO DIỆN CHÍNH
  // ==========================================================================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 pb-24 md:pb-10">
      {/* Toast thông báo */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-lg text-white text-sm font-medium flex items-center gap-2 transition-all ${
            toast.type === 'error'
              ? 'bg-red-600'
              : toast.type === 'info'
              ? 'bg-indigo-600'
              : 'bg-emerald-600'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Header */}
      <header className="bg-gradient-to-r from-blue-800 to-slate-900 text-white sticky top-0 z-30 shadow-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="bg-blue-500/20 p-2 rounded-xl border border-blue-400/30">
              <Truck className="w-6 h-6 text-blue-300" />
            </div>
            <div>
              <h1 className="font-bold text-base md:text-lg leading-tight">
                Sổ Tay Nhà Xe Vận Tải
              </h1>
              <div className="flex items-center gap-2 text-[11px] text-blue-200">
                <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Đồng bộ Cloud ({carriers.length} xe)</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 md:gap-2">
            {/* Tên người trực */}
            <button
              onClick={() => setShowOperatorModal(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium transition"
              title="Đặt tên người cập nhật"
            >
              <UserCheck className="w-3.5 h-3.5 text-emerald-300" />
              <span className="max-w-[80px] truncate">
                {operatorName || 'Đặt tên'}
              </span>
            </button>

            {/* Khóa PIN */}
            <button
              onClick={() => {
                setNewPinValue(groupPin);
                setShowPinModal(true);
              }}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                groupPin
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
              title="Cài đặt mã PIN bảo vệ nhóm"
            >
              {groupPin ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">Mã PIN</span>
            </button>

            {/* Chia sẻ & Cài App */}
            <button
              onClick={handleInstallClick}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold shadow-sm transition"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Chia sẻ & Cài App</span>
            </button>
          </div>
        </div>
      </header>

      {/* Cảnh báo lỗi kết nối Firebase nếu chưa cấu hình */}
      {syncError && (
        <div className="max-w-5xl mx-auto px-4 mt-4">
          <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl text-sm flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Chưa kết nối được cơ sở dữ liệu đám mây</p>
              <p className="text-xs mt-1">{syncError}</p>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 pt-4">
        {/* Thanh chuyển chế độ trên Desktop */}
        <div className="hidden md:flex items-center justify-between mb-4 bg-white p-2 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex gap-2">
            <button
              onClick={() => setActiveTab('list')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition ${
                activeTab === 'list'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Search className="w-4 h-4" />
              Danh sách nhà xe ({carriers.length})
            </button>
            <button
              onClick={() => {
                resetForm();
                setActiveTab('form');
              }}
              className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition ${
                activeTab === 'form'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Plus className="w-4 h-4" />
              {editingId ? 'Đang sửa nhà xe' : 'Thêm nhà xe mới'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCSV}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất Excel
            </button>
            <button
              onClick={() => excelInputRef.current?.click()}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              Nhập CSV
            </button>
            <input
              ref={excelInputRef}
              type="file"
              accept=".csv"
              onChange={handleImportCSV}
              className="hidden"
            />
          </div>
        </div>

        {/* ================================================================== */}
        {/* TAB 1: FORM THÊM / CẬP NHẬT NHÀ XE                                 */}
        {/* ================================================================== */}
        {activeTab === 'form' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 md:p-6 mb-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Truck className="w-5 h-5 text-blue-700" />
                {editingId ? 'Cập nhật thông tin nhà xe' : 'Thêm thông tin nhà xe mới'}
              </h2>
              {editingId && (
                <button
                  onClick={() => {
                    resetForm();
                    setActiveTab('list');
                  }}
                  className="text-xs text-slate-500 hover:text-slate-800 underline"
                >
                  Hủy sửa
                </button>
              )}
            </div>

            {/* Chọn phương thức nhập */}
            <div className="grid grid-cols-3 gap-2 mb-5 bg-slate-100 p-1.5 rounded-xl">
              <button
                type="button"
                onClick={() => setInputMode('manual')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  inputMode === 'manual'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Nhập từng ô</span>
              </button>
              <button
                type="button"
                onClick={() => setInputMode('text')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  inputMode === 'text'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Dán đoạn Text</span>
              </button>
              <button
                type="button"
                onClick={() => setInputMode('image')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  inputMode === 'image'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Dán / Tải Ảnh</span>
              </button>
            </div>

            {/* Khung dán đoạn text AI */}
            {inputMode === 'text' && (
              <div className="mb-5 p-4 bg-blue-50/70 border border-blue-200 rounded-xl space-y-3">
                <label className="block text-xs font-semibold text-blue-900">
                  Dán tin nhắn Zalo, SMS hoặc thông tin nhà xe vào đây:
                </label>
                <textarea
                  rows={4}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Ví dụ: Nhà xe Thành Công - 0987.654.321 chuyên tuyến Hà Nội - Hải Phòng, xuất phát bến Nước Ngầm, xe tải 5 tấn..."
                  className="w-full p-3 text-sm bg-white border border-blue-200 rounded-xl focus:ring-2 focus:ring-blue-600 outline-none"
                />
                <button
                  type="button"
                  disabled={isExtracting || !rawText.trim()}
                  onClick={() => extractWithGemini({ textPayload: rawText })}
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  {isExtracting ? 'Đang phân tích...' : 'Tự động điền vào các trường bên dưới'}
                </button>
              </div>
            )}

            {/* Khung dán ảnh / OCR */}
            {inputMode === 'image' && (
              <div className="mb-5 p-4 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-3">
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-indigo-300 bg-white hover:bg-indigo-50/50 rounded-xl p-6 text-center cursor-pointer transition"
                >
                  <ImageIcon className="w-8 h-8 text-indigo-500 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-700">
                    Bấm để chọn ảnh hoặc nhấn <kbd className="px-1.5 py-0.5 bg-slate-200 rounded text-xs">Ctrl + V</kbd> để dán ảnh chụp màn hình
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Hỗ trợ ảnh danh thiếp, ảnh chụp tin nhắn Zalo, biển hiệu nhà xe
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) processImageFile(f);
                    }}
                    className="hidden"
                  />
                </div>
                {imagePreview && (
                  <div className="relative inline-block">
                    <img
                      src={imagePreview}
                      alt="Preview"
                      className="max-h-48 rounded-lg border border-slate-300"
                    />
                  </div>
                )}
              </div>
            )}

            {aiMessage && (
              <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center gap-2">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>{aiMessage}</span>
              </div>
            )}

            {/* Form 5 trường dữ liệu */}
            <form onSubmit={handleSaveCarrier} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Tên nhà xe */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên nhà xe / Tài xế *
                  </label>
                  <input
                    type="text"
                    list="carrier-names"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="VD: Nhà xe Hoàng Long / Anh Tuấn"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-600 outline-none"
                  />
                  <datalist id="carrier-names">
                    {suggestions.names.map((n, i) => (
                      <option key={i} value={n} />
                    ))}
                  </datalist>
                </div>

                {/* Số điện thoại */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số điện thoại liên hệ *
                  </label>
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="VD: 0912345678"
                    className={`w-full px-3.5 py-2.5 text-sm border rounded-xl focus:ring-2 outline-none ${
                      duplicateMatch
                        ? 'border-amber-500 bg-amber-50/40 focus:ring-amber-500'
                        : 'border-slate-300 focus:ring-blue-600'
                    }`}
                  />
                </div>
              </div>

              {/* Cảnh báo trùng lặp SĐT ngay lập tức */}
              {duplicateMatch && (
                <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-xs space-y-2">
                  <div className="flex items-start gap-2 text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">
                        Phát hiện trùng số điện thoại với nhà xe đã lưu!
                      </p>
                      <p className="mt-0.5">
                        Tên: <strong>{duplicateMatch.name}</strong> • Tuyến hiện tại:{' '}
                        <strong>{duplicateMatch.route || 'Chưa ghi'}</strong>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleMergeDuplicate}
                      className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg transition"
                    >
                      Gộp & Cập nhật tuyến mới vào xe này
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditClick(duplicateMatch)}
                      className="px-3 py-1.5 bg-white border border-amber-400 text-amber-900 font-semibold rounded-lg hover:bg-amber-100"
                    >
                      Mở thẻ xe này để sửa
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Tuyến giao */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tuyến giao hàng
                  </label>
                  <input
                    type="text"
                    list="carrier-routes"
                    value={formData.route}
                    onChange={(e) => setFormData({ ...formData, route: e.target.value })}
                    placeholder="VD: Hà Nội - Thanh Hóa - Nghệ An"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-600 outline-none"
                  />
                  <datalist id="carrier-routes">
                    {suggestions.routes.map((r, i) => (
                      <option key={i} value={r} />
                    ))}
                  </datalist>
                </div>

                {/* Điểm xuất phát */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Điểm xuất phát / Bến bãi
                  </label>
                  <input
                    type="text"
                    list="carrier-origins"
                    value={formData.origin}
                    onChange={(e) => setFormData({ ...formData, origin: e.target.value })}
                    placeholder="VD: Bến xe Giáp Bát / Kho Long Biên"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-600 outline-none"
                  />
                  <datalist id="carrier-origins">
                    {suggestions.origins.map((o, i) => (
                      <option key={i} value={o} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Ghi chú */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú (loại xe, tải trọng, giờ chạy, biển số...)
                </label>
                <textarea
                  rows={2}
                  value={formData.note}
                  onChange={(e) => setFormData({ ...formData, note: e.target.value })}
                  placeholder="VD: Xe tải 3.5 tấn thùng kín, xuất bến 18h hàng ngày, nhận ghép hàng..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-600 outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setActiveTab('list');
                  }}
                  className="px-4 py-2.5 text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  Quay lại danh sách
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl shadow-sm flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {editingId ? 'Lưu cập nhật' : 'Lưu nhà xe'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ================================================================== */}
        {/* TAB 2: TÌM KIẾM & DANH SÁCH NHÀ XE                                 */}
        {/* ================================================================== */}
        {activeTab === 'list' && (
          <div className="space-y-4">
            {/* Thanh tìm kiếm toàn văn */}
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <div className="relative">
                <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm theo tên nhà xe, 4 số cuối SĐT, tuyến đường, điểm xuất phát, ghi chú..."
                  className="w-full pl-11 pr-10 py-3 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-600 outline-none"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Bộ lọc nhanh */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {duplicatePhoneSet.size > 0 && (
                    <button
                      onClick={() => setFilterDuplicateOnly(!filterDuplicateOnly)}
                      className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition ${
                        filterDuplicateOnly
                          ? 'bg-amber-600 text-white'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Rà soát trùng SĐT ({duplicatePhoneSet.size})
                    </button>
                  )}

                  {suggestions.origins.length > 0 && (
                    <select
                      value={selectedOriginFilter}
                      onChange={(e) => setSelectedOriginFilter(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 font-medium outline-none"
                    >
                      <option value="">Tất cả điểm xuất phát</option>
                      {suggestions.origins.map((org, idx) => (
                        <option key={idx} value={org}>
                          {org}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <span className="text-slate-500 font-medium">
                  Hiển thị {filteredCarriers.length} / {carriers.length} nhà xe
                </span>
              </div>
            </div>

            {/* Danh sách thẻ nhà xe */}
            {loading ? (
              <div className="text-center py-12 text-slate-500 flex flex-col items-center gap-2">
                <RefreshCw className="w-6 h-6 animate-spin text-blue-600" />
                <span className="text-sm">Đang đồng bộ danh sách nhà xe...</span>
              </div>
            ) : filteredCarriers.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
                <Truck className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="font-semibold text-slate-700">Chưa tìm thấy nhà xe phù hợp</p>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  Thử đổi từ khóa tìm kiếm hoặc thêm nhà xe mới vào sổ tay chung.
                </p>
                <button
                  onClick={() => {
                    resetForm();
                    setActiveTab('form');
                  }}
                  className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Thêm nhà xe đầu tiên
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredCarriers.map((item) => {
                  const cleanPhone = normalizePhone(item.phone);
                  const isDupe = duplicatePhoneSet.has(cleanPhone);

                  return (
                    <div
                      key={item.id}
                      className={`bg-white rounded-2xl border p-4 shadow-sm hover:shadow-md transition flex flex-col justify-between ${
                        isDupe ? 'border-amber-300' : 'border-slate-200'
                      }`}
                    >
                      <div>
                        {/* Dòng tiêu đề thẻ */}
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-bold text-base text-slate-900">
                                {item.name || 'Nhà xe chưa đặt tên'}
                              </h3>
                              {isDupe && (
                                <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded-full">
                                  Trùng SĐT
                                </span>
                              )}
                            </div>
                            <a
                              href={`tel:${cleanPhone}`}
                              className="inline-flex items-center gap-1.5 text-blue-700 font-bold text-sm mt-1 hover:underline"
                            >
                              <Phone className="w-3.5 h-3.5" />
                              {formatPhoneDisplay(item.phone)}
                            </a>
                          </div>

                          {/* Nút thao tác nhanh */}
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => copyCarrierInfo(item)}
                              className="p-2 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition"
                              title="Sao chép thông tin gửi Zalo"
                            >
                              {copiedId === item.id ? (
                                <Check className="w-4 h-4 text-emerald-600" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              onClick={() => handleEditClick(item)}
                              className="p-2 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition"
                              title="Chỉnh sửa"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteClick(item)}
                              className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                              title="Xóa"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Chi tiết tuyến, điểm đi, ghi chú */}
                        <div className="space-y-1.5 text-xs text-slate-600 mt-3">
                          {item.route && (
                            <div className="flex items-start gap-2">
                              <Navigation className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span>
                                <strong className="text-slate-700">Tuyến giao:</strong> {item.route}
                              </span>
                            </div>
                          )}
                          {item.origin && (
                            <div className="flex items-start gap-2">
                              <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                              <span>
                                <strong className="text-slate-700">Điểm đi:</strong> {item.origin}
                              </span>
                            </div>
                          )}
                          {item.note && (
                            <div className="flex items-start gap-2 bg-slate-50 p-2 rounded-lg border border-slate-100 mt-2">
                              <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                              <span className="text-slate-600">{item.note}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Footer thẻ: Gọi điện, Zalo & Người cập nhật */}
                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {cleanPhone && (
                            <>
                              <a
                                href={`tel:${cleanPhone}`}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1"
                              >
                                <Phone className="w-3 h-3" />
                                Gọi ngay
                              </a>
                              <a
                                href={`https://zalo.me/${cleanPhone}`}
                                target="_blank"
                                rel="noreferrer"
                                className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-lg flex items-center gap-1"
                              >
                                <MessageCircle className="w-3 h-3" />
                                Zalo
                              </a>
                            </>
                          )}
                        </div>

                        <span className="text-[10px] text-slate-400 truncate max-w-[130px]">
                          Cập nhật: {item.updatedBy || 'Nhóm'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* ==================================================================== */}
      {/* THANH ĐIỀU HƯỚNG DƯỚI CÙNG CHO ĐIỆN THOẠI (SAFE AREA)                */}
      {/* ==================================================================== */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 z-30 pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-4 h-14">
          <button
            onClick={() => setActiveTab('list')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              activeTab === 'list' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <Search className="w-4 h-4" />
            <span>Danh sách</span>
          </button>

          <button
            onClick={() => {
              resetForm();
              setInputMode('manual');
              setActiveTab('form');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              activeTab === 'form' && inputMode !== 'image' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>Thêm xe</span>
          </button>

          <button
            onClick={() => {
              resetForm();
              setInputMode('image');
              setActiveTab('form');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              activeTab === 'form' && inputMode === 'image' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            <span>Quét ảnh</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-slate-500"
          >
            <Download className="w-4 h-4" />
            <span>Xuất Excel</span>
          </button>
        </div>
      </nav>

      {/* ==================================================================== */}
      {/* MODAL 1: ĐẶT TÊN NGƯỜI CẬP NHẬT                                      */}
      {/* ==================================================================== */}
      {showOperatorModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-xl">
            <h3 className="font-bold text-base text-slate-900 mb-1">
              Tên người cập nhật trên máy này
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Giúp cả nhóm biết ai vừa thêm hoặc sửa thông tin nhà xe.
            </p>
            <input
              type="text"
              value={operatorName}
              onChange={(e) => setOperatorName(e.target.value)}
              placeholder="VD: Hùng - Kho HN"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl mb-4 outline-none focus:ring-2 focus:ring-blue-600"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowOperatorModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-xl"
              >
                Đóng
              </button>
              <button
                onClick={() => {
                  localStorage.setItem('tm_operator_name', operatorName.trim());
                  setShowOperatorModal(false);
                  showToast('Đã lưu tên người trực!');
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-xl"
              >
                Lưu tên
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 2: CÀI ĐẶT MÃ PIN NHÓM                                         */}
      {/* ==================================================================== */}
      {showPinModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-xl">
            <h3 className="font-bold text-base text-slate-900 mb-1 flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-600" />
              Mã PIN bảo vệ nhóm dùng chung
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Đặt mã PIN 4-6 số để chỉ thành viên trong nhóm mới xem/sửa được danh sách. Để trống nếu muốn mở tự do.
            </p>
            <form onSubmit={handleSaveGroupPin}>
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                value={newPinValue}
                onChange={(e) => setNewPinValue(e.target.value)}
                placeholder="VD: 1234 (để trống để tắt)"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl mb-4 outline-none focus:ring-2 focus:ring-blue-600"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPinModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-xl"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-xl"
                >
                  Lưu cài đặt PIN
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 3: CHIA SẺ NHÓM & HƯỚNG DẪN CÀI APP RA MÀN HÌNH CHÍNH          */}
      {/* ==================================================================== */}
      {showShareModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-blue-700" />
                Cài App & Chia sẻ cho nhóm
              </h3>
              <button
                onClick={() => setShowShareModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mã QR */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center mb-4">
              <img
                src={qrImageUrl}
                alt="QR Code truy cập ứng dụng"
                className="w-40 h-40 mx-auto rounded-lg border border-white shadow-sm bg-white p-1"
              />
              <p className="text-[11px] text-slate-500 mt-2 break-all">{currentAppUrl}</p>
            </div>

            {/* Nút copy tin nhắn hướng dẫn gửi nhóm Zalo */}
            <button
              onClick={() => {
                navigator.clipboard.writeText(zaloGuideMessage);
                setCopiedShareText(true);
                setTimeout(() => setCopiedShareText(false), 2500);
                showToast('Đã copy link + hướng dẫn gửi nhóm Zalo!');
              }}
              className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 mb-4 transition"
            >
              {copiedShareText ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedShareText
                ? 'Đã sao chép mẫu tin nhắn!'
                : 'Copy link & hướng dẫn gửi nhóm Zalo'}
            </button>

            {/* Hướng dẫn cài trên điện thoại */}
            <div className="space-y-2.5 text-xs text-slate-600 bg-blue-50/60 p-3.5 rounded-xl border border-blue-100">
              <p className="font-bold text-slate-800">Cách tạo icon như App trên điện thoại:</p>
              <p>
                <strong>1. iPhone / iPad:</strong> Mở link bằng <strong>Safari</strong> → Bấm nút{' '}
                <strong>Chia sẻ</strong> (ô vuông mũi tên lên) → Chọn{' '}
                <strong>Thêm vào Màn hình chính</strong>.
              </p>
              <p>
                <strong>2. Android:</strong> Mở link bằng <strong>Chrome</strong> → Bấm dấu{' '}
                <strong>3 chấm</strong> góc trên bên phải → Chọn{' '}
                <strong>Cài đặt ứng dụng</strong> hoặc <strong>Thêm vào Màn hình chính</strong>.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
