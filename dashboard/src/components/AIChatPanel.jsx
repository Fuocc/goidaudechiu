import { useState, useRef, useEffect } from 'react';
import { CheckCircle, CaretDown, CaretUp, ArrowBendUpLeft, ArrowCounterClockwise, X, CaretLeft, ArrowUp, ArrowElbowDownRight } from '@phosphor-icons/react';
import { request } from '../api';
import '../styles/ai-chat.css';
import geminiLogo from '../assets/gemini-logo.svg';
import { Tooltip } from '../components/ui/tooltip';
import { PLACEHOLDER_SERVICE_NAME } from '../config/business';
import { clickableProps } from '../utils/a11y';
import { useConfirm } from './ConfirmDialog';
import { useAppUI } from '../context/AppUIContext';
import { toast } from './appToast';
import { useBusy } from '../hooks/useBusy';
import BusyLabel from './BusyLabel';
import { shownChoices, choiceSend } from './aiChat/choices';
import { installTapRipple } from './motion/tapRipple';
import '../styles/service-editor.css'; // .tap + vệt chạm dùng chung

const BRANCH_STORAGE_KEY = 'yoi_ai_branch';
const CHAT_STORAGE_KEY = 'yoi_ai_chat_messages';
const LEGACY_CHAT_STORAGE_KEY = 'chatlgbt_messages'; // tên cũ — đọc một lần để không mất lịch sử chat

// Tiêu đề thẻ kết quả dựa trên các thao tác THỰC SỰ đã thay đổi lịch (backend trả về `actions`)
function getActionTitle(actions) {
  const count = (type) => actions
    .filter(a => a.type === type)
    .reduce((sum, a) => sum + (a.booking_ids?.length || 0), 0);
  const parts = [];
  if (count('create')) parts.push(`Đã tạo ${count('create')} lịch`);
  if (count('update')) parts.push(`Đã cập nhật ${count('update')} lịch`);
  if (count('check_in')) parts.push(`Đã báo khách tới`);
  if (count('cancel')) parts.push(`Đã hủy ${count('cancel')} lịch`);
  if (count('restore')) parts.push(`Đã khôi phục ${count('restore')} lịch`);
  return parts.join(' · ') || 'Đã thực hiện';
}

function AIChatPanel({ onClose, currentBranchId }) {
  const confirmDialog = useConfirm();
  const { refreshBookings, aiReplyTarget, clearAiReplyTarget } = useAppUI();
  const [messages, setMessages] = useState(() => {
    try {
      const saved = localStorage.getItem(CHAT_STORAGE_KEY) || localStorage.getItem(LEGACY_CHAT_STORAGE_KEY);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error('Failed to load chat history', e);
    }
    return [
      {
        id: 'welcome',
        sender: 'ai',
        text: 'Xin chào! Mình là Ý Chatbot, trợ lý đặt lịch nhanh của bạn. 🌟',
        isWelcome: true
      }
    ];
  });
  const [inputText, setInputText] = useState('');
  const [selectedBranch, setSelectedBranch] = useState(currentBranchId);
  // Gửi lệnh / hoàn tác đang chạy. run() khóa đồng bộ bằng ref → Enter/bấm đúp nhanh
  // (trước khi React kịp render lại `disabled`) không gửi lệnh hay hoàn tác 2 lần.
  const { run, isBusy } = useBusy();
  const loading = isBusy('send');
  const messagesEndRef = useRef(null);

  // Command History States
  const [commandHistory, setCommandHistory] = useState(() => {
    try {
      const saved = localStorage.getItem('yoi_command_history');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      console.error('Failed to load command history', e);
      return [];
    }
  });
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [unfinishedText, setUnfinishedText] = useState('');

  // States for Custom UI and Actions
  const [isBranchSelectOpen, setIsBranchSelectOpen] = useState(false);
  const [replyingTo, setReplyingTo] = useState(null); // { bookingId, label }

  const branchDropdownRef = useRef(null);
  const textareaRef = useRef(null);

  // "Chat AI" từ thẻ lịch → gắn lịch đó làm ngữ cảnh trả lời
  useEffect(() => { installTapRipple(); }, []);

  useEffect(() => {
    if (!aiReplyTarget) return;
    setReplyingTo(aiReplyTarget);
    clearAiReplyTarget();
    textareaRef.current?.focus();
  }, [aiReplyTarget, clearAiReplyTarget]);

  // Click outside listener to close custom dropdown
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (branchDropdownRef.current && !branchDropdownRef.current.contains(event.target)) {
        setIsBranchSelectOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [inputText]);

  // Focus textarea when clicking anywhere on the card
  useEffect(() => {
    const card = textareaRef.current?.closest('.ai-chat-input-card');
    if (!card) return;

    const handleCardClick = (e) => {
      if (!e.target.closest('button, select, .custom-branch-select-container')) {
        textareaRef.current?.focus();
      }
    };

    card.addEventListener('click', handleCardClick);
    return () => card.removeEventListener('click', handleCardClick);
  }, []);

  // Save chat history to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages));
      localStorage.removeItem(LEGACY_CHAT_STORAGE_KEY); // đã chuyển sang khóa mới
    } catch (e) {
      console.error('Failed to save chat history', e);
    }
  }, [messages]);

  // Load branches
  const [branches, setBranches] = useState([]);

  useEffect(() => {
    const loadBranches = async () => {
      try {
        const b = await request('/branches');
        const list = b || [];
        setBranches(list);
        // Ưu tiên: chi nhánh truyền vào → chi nhánh đã chọn lần trước → chi nhánh đầu tiên
        let saved = '';
        try { saved = localStorage.getItem(BRANCH_STORAGE_KEY) || ''; } catch (e) { /* ignore */ }
        const savedValid = list.some(br => br.id === saved) ? saved : '';
        setSelectedBranch(currentBranchId || savedValid || list[0]?.id || '');
      } catch (err) {
        console.error(err);
      }
    };
    loadBranches();
  }, [currentBranchId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const getNowTime = () => {
    return new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  };

  const getReplyLabel = (text) => {
    if (!text) return 'LỊCH HẸN';
    const parts = text.split(',');
    let base = parts[0] || text;
    // Format 24h time parts "XX:XX" into "XX:XX AM/PM"
    base = base.replace(/lúc\s+(\d{1,2}):(\d{2})/i, (match, h, m) => {
      let hour = parseInt(h);
      const ampm = hour >= 12 ? 'PM' : 'AM';
      hour = hour % 12;
      hour = hour ? hour : 12;
      return `LÚC ${hour}:${m} ${ampm}`;
    });
    return `LỊCH ${base.toUpperCase()}`;
  };

  // Enter và nút gửi đều đi qua đây; đang gửi thì run() bỏ qua lần gọi thứ 2
  const handleSend = (e) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || loading) return;
    return run('send', () => sendCommand(inputText));
  };

  // Bấm 1 lựa chọn dưới câu hỏi của AI → gửi như người dùng gõ, kèm lịch của khách được chọn (#42)
  const handleChoice = (choice) => {
    const send = choiceSend(choice);
    if (!send || loading) return;
    return run('send', () => sendCommand(send.command, { replyIds: send.replyIds }));
  };

  const sendCommand = async (commandText, { replyIds } = {}) => {
  setInputText('');

  // 1. Append User Message
  const userMsg = {
    id: Date.now().toString(),
    sender: 'user',
    text: commandText,
    time: getNowTime()
  };
  setMessages(prev => [...prev.filter(m => m.id !== 'welcome'), userMsg].slice(-50));

  // 2. Manage Input History tracking
  if (commandText.trim() && commandText !== commandHistory[0]) {
    setCommandHistory(prev => {
      const newHistory = [commandText, ...prev].slice(0, 50);
      try { localStorage.setItem('yoi_command_history', JSON.stringify(newHistory)); } catch (e) {}
      return newHistory;
    });
  }
  setHistoryIndex(-1);
  setUnfinishedText('');

  const replyContextIds = replyIds || (replyingTo ? replyingTo.bookingIds : undefined);
  setReplyingTo(null);

  try {
    const data = await request('/bookings/command-v2', {
      method: 'POST',
      body: JSON.stringify({
        command: commandText,
        current_branch_id: selectedBranch,
        reply_to_booking_ids: replyContextIds,
        // Chỉ gửi hội thoại thật (bỏ tin lỗi / hoàn tác / chào) để AI không bị nhiễu ngữ cảnh
        conversation_history: messages
          .filter(m => m.id !== 'welcome' && !m.isError && !m.isUndoSuccess && !m.isUndoNote && m.text)
          .slice(-10)
          .map(m => ({
            role: m.sender === 'user' ? 'user' : 'model',
            text: m.text
          }))
      })
    });

    if (!data || !data.success) {
      throw new Error(data?.error || 'Không xử lý được yêu cầu.');
    }

    const actions = Array.isArray(data.actions) ? data.actions : [];
    const bookingIds = [...new Set(actions.flatMap(a => a.booking_ids || []))];

    const aiMsg = {
      id: (Date.now() + 1).toString(),
      sender: 'ai',
      time: getNowTime(),
      text: data.reply,
      toolLog: data.tool_log || [],
      // Chỉ hiện thẻ "thành công" + nút Hoàn tác khi thật sự có lịch bị thay đổi.
      // AI hỏi lại / chỉ tìm kiếm → hiện tin nhắn thường, không có nút nguy hiểm.
      isSuccess: actions.length > 0,
      title: actions.length > 0 ? getActionTitle(actions) : undefined,
      actions,
      bookings: bookingIds,
      choices: Array.isArray(data.choices) ? data.choices : []
    };

    // Auto-set replyingTo if checked-in a "Giữ chỗ" booking
    const checkIn = actions.find(a => a.type === 'check_in');
    if (checkIn && data.tool_result?.bookings) {
      const hasGiuCho = data.tool_result.bookings.some(b => b?.services?.name === PLACEHOLDER_SERVICE_NAME);
      if (hasGiuCho) {
        setReplyingTo({
          bookingIds: checkIn.booking_ids,
          label: getReplyLabel(data.reply)
        });
      }
    }

    setMessages(prev => [...prev, aiMsg].slice(-50));
    
    // Trigger calendars to refresh data
    refreshBookings();

  } catch (err) {
    console.error('AI Command Error:', err);
    setMessages(prev => [...prev, {
      id: (Date.now() + 1).toString(),
      sender: 'ai',
      text: `Lỗi: ${err.message}`,
      isError: true,
      time: getNowTime()
    }].slice(-50));
  }
};

  // Hoàn tác được thực hiện ở server dựa trên danh sách `actions` (tạo → xóa lịch vừa tạo,
  // sửa / check-in / hủy → khôi phục đầy đủ dữ liệu cũ kể cả trạng thái).
  const handleUndo = (msg) => {
    if (!msg.actions || msg.actions.length === 0) return;
    return run(`undo:${msg.id}`, () => undoMessage(msg));
  };

  const undoMessage = async (msg) => {
    const messageId = msg.id;
    try {
      const result = await request('/bookings/undo', {
        method: 'POST',
        body: JSON.stringify({ actions: msg.actions })
      });

      // Append a system message confirming the undo
      const newMsgs = [{
        id: (Date.now() + 2).toString(),
        sender: 'ai',
        text: 'Hoàn tác đặt lịch thành công!',
        isUndoSuccess: true,
        time: getNowTime()
      }];
      const skippedCount = Array.isArray(result?.skipped) ? result.skipped.length : 0;
      if (skippedCount > 0) {
        newMsgs.push({
          id: (Date.now() + 3).toString(),
          sender: 'ai',
          text: `Có ${skippedCount} lịch đã được chỉnh sửa sau thao tác của AI nên được giữ nguyên, không hoàn tác.`,
          isUndoNote: true,
          time: getNowTime()
        });
      }
      // Đánh dấu `undone` ngay trên tin nhắn (được lưu localStorage) → tải lại trang nút Hoàn tác không hiện lại
      setMessages(prev => [...prev.map(m => (m.id === messageId ? { ...m, undone: true } : m)), ...newMsgs].slice(-50));

      // Trang Lịch hẹn tải lại
      refreshBookings();
    } catch (err) {
      console.error('Undo booking error:', err);
      toast.error(`Không thể hoàn tác đặt lịch: ${err.message}`);
    }
  };

  const showWelcomeScreen = messages.length <= 1 && !loading;

  // Custom Branch Trigger label calculation
  const activeBranchObj = branches.find(b => b.id === selectedBranch);
  const activeBranchShortName = activeBranchObj
    ? (activeBranchObj.name.split(' - ')[0] || activeBranchObj.name)
    : 'Chọn CN';

  return (
    <div className="ai-chat-panel">
      {/* Header */}
      <div className="ai-chat-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button className="ai-chat-close-btn" onClick={onClose}>
          <CaretLeft size={20} color="#44403C" /> Trở về
        </button>
        <Tooltip content="Tắt trợ lí AI">
          <img src={geminiLogo} alt="Gemini logo" onClick={onClose} style={{ cursor: 'pointer' }} />
        </Tooltip>
      </div>

      {/* Main Area */}
      <div className="ai-chat-body-container">
        {showWelcomeScreen ? (
          <div className="ai-chat-welcome-screen">
            <h2 className="welcome-title">Xin chào!</h2>
            <p className="welcome-subtitle">Bạn muốn chỉnh lịch gì nào?</p>
          </div>
        ) : (
          <div className="ai-chat-messages">
            {messages.map((msg) => {
              const isUndone = !!msg.undone;
              return (
                <div key={msg.id} className={`ai-chat-message-row ${msg.sender} ${isUndone ? 'undone' : ''}`}>
                  {/* Welcome message */}
                  {msg.sender === 'ai' && msg.isWelcome && (
                    <div className="ai-chat-bubble ai">
                      <p className="ai-chat-text">{msg.text}</p>
                    </div>
                  )}

                  {/* User message */}
                  {msg.sender === 'user' && (
                    <div className="ai-chat-bubble user">
                      <p className="ai-chat-text">{msg.text}</p>
                      {msg.time && <span className="ai-chat-time">{msg.time}</span>}
                    </div>
                  )}

                  {/* AI response */}
                  {msg.sender === 'ai' && !msg.isWelcome && (
                    <div className="ai-chat-bubble ai">
                      {msg.isSuccess ? (
                        <div className="ai-success-card">
                          <div className="ai-success-header">
                            <CheckCircle className="ai-success-icon" />
                            <strong>{msg.title}</strong>
                          </div>
                          <p className="ai-success-summary">{msg.text}</p>

                          {/* AI Tool used logs */}
                          {msg.toolLog?.length > 0 && (
                            <div className="ai-tool-log">
                              {msg.toolLog.map((t, i) => (
                                <span key={i} className="ai-tool-badge">
                                  ⚙ {t.tool}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Reply / Undo Buttons — chỉ cho tin nhắn có thao tác thật (actions từ server) */}
                          {!isUndone && msg.actions?.length > 0 && msg.bookings?.length > 0 && (
                            <div className="ai-action-buttons-row">
                              <button
                                type="button"
                                className="ai-action-btn reply"
                                onClick={() => {
                                  setReplyingTo({
                                    bookingIds: msg.bookings,
                                    label: getReplyLabel(msg.text)
                                  });
                                }}
                                disabled={isBusy()}
                              >
                                <ArrowBendUpLeft size={13} /> Trả lời
                              </button>
                              <button
                                type="button"
                                className="ai-action-btn undo"
                                onClick={() => handleUndo(msg)}
                                disabled={loading || isBusy(`undo:${msg.id}`)}
                                aria-busy={isBusy(`undo:${msg.id}`)}
                              >
                                <BusyLabel busy={isBusy(`undo:${msg.id}`)} text="Đang hoàn tác...">
                                  <ArrowCounterClockwise size={12} />
                                  Hoàn tác
                                </BusyLabel>
                              </button>
                            </div>
                          )}

                          {isUndone && (
                            <div className="ai-undone-badge">
                              <ArrowCounterClockwise size={12} /> Đã hoàn tác lịch hẹn
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="ai-chat-text" style={msg.isUndoSuccess || msg.text?.includes('Hoàn tác đặt lịch thành công!') ? { display: 'flex', alignItems: 'center', gap: '6px' } : undefined}>
                          {(msg.isUndoSuccess || msg.text?.includes('Hoàn tác đặt lịch thành công!')) ? (
                            <>
                              <ArrowElbowDownRight size={11} color="#A8A29E" style={{ flexShrink: 0 }} />
                              <span>Hoàn tác đặt lịch thành công!</span>
                            </>
                          ) : (
                            msg.text
                          )}
                        </p>
                      )}
                      {msg.time && <span className="ai-chat-time">{msg.time}</span>}
                      {shownChoices(messages, msg.id, { sending: loading }).length > 0 && (
                        <div className="ai-choices" role="group" aria-label="Chọn nhanh">
                          {shownChoices(messages, msg.id).map((c, i) => (
                            <button
                              key={`${c.label}-${i}`}
                              type="button"
                              className="ai-choice tap"
                              style={{ '--i': i }}
                              onClick={() => handleChoice(c)}
                            >
                              {c.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Loading dots */}
            {loading && (
              <div className="ai-chat-message-row ai">
                <div className="ai-chat-bubble ai loading-bubble">
                  <span className="dot"></span>
                  <span className="dot"></span>
                  <span className="dot"></span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Input area */}
      <div className="ai-chat-input-wrapper">
        {/* Reply Context Bar */}
        {replyingTo && (
          <div className="ai-reply-context-bar">
            <div className="ai-reply-context-content">
              <span className="ai-reply-context-arrow"><ArrowElbowDownRight size={11} color="#A8A29E" />
              </span>
              <span>{replyingTo.label}</span>
            </div>
            <button
              type="button"
              className="ai-reply-close-btn"
              onClick={() => setReplyingTo(null)}
              title="Hủy phản hồi"
            >
              <X size={14} />
            </button>
          </div>
        )}

        <form onSubmit={handleSend} className="ai-chat-input-card">
          <textarea
            ref={textareaRef}
            className="ai-chat-textarea"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Hãy nói Ý nghe..."
            disabled={loading}
            rows={1}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              } else if (e.key === 'ArrowUp') {
                if (commandHistory.length > 0) {
                  e.preventDefault();
                  if (historyIndex === -1) {
                    setUnfinishedText(inputText);
                  }
                  const nextIndex = Math.min(historyIndex + 1, commandHistory.length - 1);
                  setHistoryIndex(nextIndex);
                  setInputText(commandHistory[nextIndex]);
                }
              } else if (e.key === 'ArrowDown') {
                if (historyIndex > -1) {
                  e.preventDefault();
                  const nextIndex = historyIndex - 1;
                  setHistoryIndex(nextIndex);
                  if (nextIndex === -1) {
                    setInputText(unfinishedText);
                  } else {
                    setInputText(commandHistory[nextIndex]);
                  }
                }
              }
            }}
          />
          <div className="ai-chat-input-bottom">
            {/* Custom Branch Dropdown */}
            <div className="custom-branch-select-container" ref={branchDropdownRef}>
              <button
                type="button"
                className="custom-branch-select-trigger"
                onClick={() => setIsBranchSelectOpen(!isBranchSelectOpen)}
                disabled={loading}
              >
                <span>{activeBranchShortName}</span>
                {isBranchSelectOpen ? <CaretUp size={15} /> : <CaretDown size={15} />}
              </button>
              {isBranchSelectOpen && (
                <div className="custom-branch-dropdown">
                  {branches.map(b => {
                    const parts = b.name.split(' - ');
                    const shortName = parts[0] || b.name;
                    const address = parts[1] || '';
                    const isActive = b.id === selectedBranch;
                    const chooseBranch = () => {
                      setSelectedBranch(b.id);
                      try { localStorage.setItem(BRANCH_STORAGE_KEY, b.id); } catch (e) { /* ignore */ }
                      setIsBranchSelectOpen(false);
                    };
                    return (
                      <div
                        key={b.id}
                        className={`custom-branch-option ${isActive ? 'active' : ''}`}
                        onClick={chooseBranch}
                        {...clickableProps(chooseBranch)}
                      >
                        <div className="branch-option-short">{shortName}</div>
                        {address && <div className="branch-option-address">{address}</div>}
                      </div>
                    );
                  })}
                  {messages.length > 1 && (
                    <>
                      <div className='option-divider' style={{ backgroundColor: '#E7E5E4', margin: '8px auto', height: 1, width: 'calc(100% - 16px)' }}>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          if (await confirmDialog({ message: 'Bạn có chắc chắn muốn xóa toàn bộ lịch sử chat?', confirmText: 'Xóa', danger: true })) {
                            const welcomeMsg = [
                              {
                                id: 'welcome',
                                sender: 'ai',
                                text: 'Xin chào! Mình là Ý Chatbot, trợ lý đặt lịch nhanh của bạn. 🌟',
                                isWelcome: true
                              }
                            ];
                            setMessages(welcomeMsg);
                            setReplyingTo(null);
                            localStorage.removeItem(CHAT_STORAGE_KEY);
                          }
                        }}
                        style={{
                          backgroundColor: 'transparent',
                          border: 'none',
                          color: '#78716C',
                          fontSize: '12px',
                          cursor: 'pointer',
                          padding: '8px',
                          borderRadius: '5px',
                          transition: 'all 0.2s ease-out',
                          textAlign: 'left'
                        }}
                        onMouseEnter={(e) => e.target.style.backgroundColor = '#F4F2F0'}
                        onMouseLeave={(e) => e.target.style.backgroundColor = 'transparent'}
                      >
                        Xóa lịch sử chat
                      </button>
                    </>
                  )}
                </div>

              )}
            </div>

            <button type="submit" className="ai-chat-arrow-btn" aria-label="Gửi" disabled={!inputText.trim() || loading} aria-busy={loading}>
              <ArrowUp size={14} />
            </button>
          </div>
        </form>
      </div>

    </div>
  );
}

export default AIChatPanel;

