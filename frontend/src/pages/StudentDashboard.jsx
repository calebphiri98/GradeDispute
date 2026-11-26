import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';

const MAX_FILE_MB = 5;
const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const NOTIFICATION_POLL_MS = 30000;

const STAGE_LABELS = {
  PENDING_PAYMENT: 'Awaiting payment verification',
  WITH_HOD: 'With Head of Department',
  WITH_LECTURER: 'Being remarked',
  WITH_DEAN: 'With Executive Dean',
  WITH_VC: 'With Vice Chancellor',
  WITH_ICT: 'Grade being updated (ICT)',
  COMPLETED: 'Completed',
  REJECTED: 'Rejected',
};

const formatStage = (stage = '') =>
  STAGE_LABELS[stage] || stage.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

const stageClass = (stage) =>
  stage === 'COMPLETED' ? 'resolved' : stage === 'REJECTED' ? 'rejected' : 'under-review';

const fmtDate = (d) => new Date(d).toLocaleDateString();
const fmtDateTime = (d) => new Date(d).toLocaleString();

export default function StudentDashboard() {
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem('user') || 'null');

  const [appeals, setAppeals] = useState([]);
  
  
  const [department, setDepartment] = useState('');
  const [moduleName, setModuleName] = useState('');
  const [reason, setReason] = useState('');
  const [file, setFile] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  
  const [loading, setLoading] = useState(false);
  const [listLoading, setListLoading] = useState(true);

  const [activeTab, setActiveTab] = useState('submit'); 
  const [banner, setBanner] = useState(null);
  const [windowInfo, setWindowInfo] = useState(null);

  const [selectedAppeal, setSelectedAppeal] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');

  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const unreadCount = notifications.filter((n) => !n.is_read).length;

    const fetchAppeals = useCallback(async () => {
    setListLoading(true);
    try {
      const data = await api.getMyAppeals();
      setAppeals(data);
    } catch (err) {
      
      setBanner({ type: 'error', text: err.message || 'Could not load your appeals.' });
      console.error("Fetch Appeals Error:", err);
    } finally {
      setListLoading(false);
    }
  }, []);

  const fetchWindow = useCallback(async () => {
    try {
      const w = await api.getStudentAppealWindow();
      const start = w.start_date;
      const end = w.end_date;
      if (!start || !end) return setWindowInfo(null);
      const endOfDay = new Date(end);
      endOfDay.setHours(23, 59, 59, 999);
      const now = new Date();
      setWindowInfo({ start, end, isOpen: now >= new Date(start) && now <= endOfDay });
    } catch {
      setWindowInfo(null); 
    }
  }, []);

  const fetchNotifications = useCallback(async (showSpinner = false) => {
    if (showSpinner) setNotifLoading(true);
    try {
      setNotifications(await api.getNotifications());
    } catch {
      
    } finally {
      if (showSpinner) setNotifLoading(false);
    }
  }, []);

    useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    fetchAppeals();
    fetchWindow();
    fetchNotifications(true);
    const timer = setInterval(() => fetchNotifications(false), NOTIFICATION_POLL_MS);
    return () => clearInterval(timer);
    
  }, []); 
  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    setBanner(null);
    if (!selected) return setFile(null);

    if (!ALLOWED_TYPES.includes(selected.type)) {
      setFile(null);
      setFileKey((k) => k + 1);
      return setBanner({ type: 'error', text: 'Proof of payment must be a PDF, JPG or PNG file.' });
    }
    if (selected.size > MAX_FILE_MB * 1024 * 1024) {
      setFile(null);
      setFileKey((k) => k + 1);
      return setBanner({ type: 'error', text: `File is too large. Maximum size is ${MAX_FILE_MB} MB.` });
    }
    setFile(selected);
  };

  const handleSubmitAppeal = async (e) => {
    e.preventDefault();
    setBanner(null);
    if (!file) return setBanner({ type: 'error', text: 'Please attach your proof of payment.' });

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('department', department);
      formData.append('moduleName', moduleName.trim());
      formData.append('reason', reason.trim());
      formData.append('proofOfPayment', file);

      await api.submitAppeal(formData);

      setDepartment('');
      setModuleName('');
      setReason('');
      setFile(null);
      setFileKey((k) => k + 1);
      await fetchAppeals();
      fetchNotifications(false);
      setActiveTab('track');
      setBanner({ type: 'success', text: 'Appeal submitted successfully.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not submit your appeal.' });
    } finally {
      setLoading(false);
    }
  };

  const openHistory = async (appeal) => {
    setSelectedAppeal(appeal);
    setHistory([]);
    setHistoryError('');
    setHistoryLoading(true);
    try {
      setHistory(await api.getAppealHistory(appeal.id));
    } catch (err) {
      setHistoryError(err.message || 'Could not load the history.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const closeHistory = () => {
    setSelectedAppeal(null);
    setHistory([]);
    setHistoryError('');
  };

  const handleOpenNotification = async (n) => {
    if (!n.is_read) {
      setNotifications((list) => list.map((x) => (x.id === n.id ? { ...x, is_read: 1 } : x)));
      try { await api.markNotificationRead(n.id); } catch { fetchNotifications(false); }
    }
    if (n.appeal_id) {
      const appeal = appeals.find((a) => a.id === n.appeal_id);
      if (appeal) {
        setActiveTab('track');
        openHistory(appeal);
      }
    }
  };

  const handleMarkAllRead = async () => {
    setNotifications((list) => list.map((x) => ({ ...x, is_read: 1 })));
    try { await api.markAllNotificationsRead(); } catch { fetchNotifications(false); }
  };

  const switchTab = (tab) => {
    setActiveTab(tab);
    setBanner(null);
    if (tab !== 'track') closeHistory();
    if (tab === 'notifications') fetchNotifications(false);
    if (tab === 'track') fetchAppeals();
  };

  const handleLogout = () => {
    localStorage.clear();
    navigate('/login');
  };

  if (!user) return null;
  const windowClosed = windowInfo && !windowInfo.isOpen;

  return (
    <div className="dashboard-page">
      <aside className="sidebar">
        <div className="sidebar-header">
          <h2>MUBAS</h2>
          <p>Student Portal</p>
        </div>
        <nav>
          <button className={`nav-item ${activeTab === 'submit' ? 'active' : ''}`} onClick={() => switchTab('submit')}>Submit New Appeal</button>
          
          {}
          <button className={`nav-item ${activeTab === 'track' ? 'active' : ''}`} onClick={() => switchTab('track')}>Track Status & History</button>
          
          <button className={`nav-item ${activeTab === 'notifications' ? 'active' : ''}`} onClick={() => switchTab('notifications')}>
            Notifications {unreadCount > 0 && <span className="notif-badge">{unreadCount}</span>}
          </button>
        </nav>
        <button className="logout-button" onClick={handleLogout}>Logout</button>
      </aside>

      <main className="dashboard-content">
        <header className="dashboard-header">
          <div>
            <h1>Welcome, {user.name}</h1>
            <p>Manage your grade appeals here.</p>
          </div>
          <div className="user-info">{user.role.toUpperCase()}</div>
        </header>

        {banner && <div className={banner.type === 'success' ? 'success-msg' : 'error-msg'}>{banner.text}</div>}

        {windowInfo && activeTab === 'submit' && (
          <div className={windowInfo.isOpen ? 'success-msg' : 'error-msg'}>
            {windowInfo.isOpen ? `The appeal window is open until ${fmtDate(windowInfo.end)}.` : `The appeal window is closed.`}
          </div>
        )}

        {activeTab === 'submit' && (
          <div className="dispute-form">
            <div className="form-header">
              <h2>Submit Appeal for Remark</h2>
              <p>The remark fee is K10,000 per module. Attach your proof of payment to proceed.</p>
            </div>
            <form onSubmit={handleSubmitAppeal}>
              
              <div className="form-field">
                <label>Department</label>
                <select value={department} onChange={(e) => setDepartment(e.target.value)} required>
                  <option value="">Select Department...</option>
                  <option value="Computer Science and Information Systems">Computer Science and Information Systems</option>
                  <option value="Business and Economic Sciences">Business and Economic Sciences</option>
                  <option value="School of Engineering"> School of Engineering</option>
                  <option value="Public and Environmental Health Sciences">Public and Environmental Health Sciences</option>
                </select>
              </div>

              <div className="form-field">
                <label>Module Name</label>
                <input type="text" placeholder="e.g., Database Systems" value={moduleName} onChange={(e) => setModuleName(e.target.value)} required />
              </div>

              <div className="form-field">
                <label>Reason for Appeal</label>
                <textarea rows="4" placeholder="Explain why you are appealing..." value={reason} onChange={(e) => setReason(e.target.value)} required />
              </div>

              <div className="form-field">
                <label>Proof of Payment (PDF, JPG or PNG, max {MAX_FILE_MB} MB)</label>
                <input key={fileKey} type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={handleFileChange} required />
              </div>

              <div className="form-actions">
                <button type="submit" className="submit-button" disabled={loading || windowClosed}>
                  {loading ? 'Submitting…' : 'Submit Appeal'}
                </button>
              </div>
            </form>
          </div>
        )}

        {activeTab === 'track' && !selectedAppeal && (
          <div className="dispute-table-container">
            <h2 className="section-title">My Appeals</h2>
            {listLoading ? <p>Loading your appeals…</p> : appeals.length === 0 ? <p>No appeals yet.</p> : (
              <table className="dispute-table">
                <thead>
                  <tr><th>Date</th><th>Department</th><th>Module</th><th>Current Stage</th><th></th></tr>
                </thead>
                <tbody>
                  {appeals.map((a) => (
                    <tr key={a.id}>
                      <td>{fmtDate(a.created_at)}</td>
                      <td>{a.department}</td>
                      <td>{a.module_name}</td>
                      <td><span className={`status ${stageClass(a.current_stage)}`}>{formatStage(a.current_stage)}</span></td>
                      <td><button className="link-button" onClick={() => openHistory(a)}>View history</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeTab === 'track' && selectedAppeal && (
          <div className="dispute-table-container">
            <button className="link-button" onClick={closeHistory}>← Back to My Appeals</button>
            <h2 className="section-title">{selectedAppeal.module_name} appeal</h2>
            <p>Department: <strong>{selectedAppeal.department}</strong></p>
            <p>Submitted on {fmtDate(selectedAppeal.created_at)}. Current stage: <span className={`status ${stageClass(selectedAppeal.current_stage)}`}>{formatStage(selectedAppeal.current_stage)}</span></p>

            <h3 className="subsection-title">History</h3>
            {historyLoading ? <p>Loading history…</p> : historyError ? <div className="error-msg">{historyError}</div> : history.length === 0 ? <p>No actions yet.</p> : (
              <ol className="timeline">
                {history.map((h, i) => (
                  <li key={h.id || i} className="timeline-item">
                    <div className="timeline-dot" />
                    <div className="timeline-body">
                      {}
                                            <strong>
                        {h.action.startsWith('COMMITTEE_') 
                          ? `University Appeals Committee: ${h.action === 'COMMITTEE_APPROVED' ? 'Decision Overturned' : 'Original Decision Upheld'}` 
                          : h.action}
                      </strong>
                      {h.comment && <p className="timeline-comment">- {h.comment}</p>}
                      <div className="timeline-meta">{h.actor_role ? `By: ${h.actor_role} · ` : ''}{fmtDateTime(h.created_at)}</div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        {activeTab === 'notifications' && (
          <div className="dispute-table-container">
            <div className="notif-header">
              <h2 className="section-title">Notifications</h2>
              {unreadCount > 0 && <button className="link-button" onClick={handleMarkAllRead}>Mark all as read</button>}
            </div>
            {notifLoading ? <p>Loading…</p> : notifications.length === 0 ? <p>You have no notifications yet.</p> : (
              <ul className="notif-list">
                {notifications.map((n) => (
                  <li key={n.id}>
                    <button className={`notif-item ${n.is_read ? '' : 'unread'}`} onClick={() => handleOpenNotification(n)}>
                      <span className="notif-message">{n.message}</span>
                      <span className="notif-time">{fmtDateTime(n.created_at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </main>
    </div>
  );
}