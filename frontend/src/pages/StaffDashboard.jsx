import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';

const POLL_MS = 30000;



const PAYMENT_VIEWER_ROLES = ['accounts'];

const ROLE_LABELS = {
  accounts: 'Accounts Officer',
  hod: 'Head of Department',
  lecturer: 'Lecturer',
  dean: 'Executive Dean',
  vc: 'Vice Chancellor',
  ict: 'ICT Officer',
};
const formatRole = (role = '') => ROLE_LABELS[role] || role.toUpperCase();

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
  STAGE_LABELS[stage] ||
  stage.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

const DECISION_LABELS = {
  approve: 'Approved',
  approved: 'Approved',
  reject: 'Rejected',
  rejected: 'Rejected',
};
const formatDecision = (d = '') => DECISION_LABELS[d.toLowerCase()] || d;

const getStatusClass = (stage) => {
  if (stage === 'COMPLETED') return 'status resolved';
  if (stage === 'REJECTED') return 'status info-required';
  return 'status under-review';
};

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString() : '');
const fmtDateTime = (d) => (d ? new Date(d).toLocaleString() : '');

export default function StaffDashboard() {
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem('user') || 'null');

  
  const canViewPayment = PAYMENT_VIEWER_ROLES.includes(user?.role);

  const [activeTab, setActiveTab] = useState('pending');
  const [banner, setBanner] = useState(null);

  const [cases, setCases] = useState([]);
  const [comments, setComments] = useState({});
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState(null);
  const [search, setSearch] = useState('');

  const [detailCase, setDetailCase] = useState(null);
  const [caseHistory, setCaseHistory] = useState([]);
  const [caseHistoryLoading, setCaseHistoryLoading] = useState(false);
  const [caseHistoryError, setCaseHistoryError] = useState('');

  const [myHistory, setMyHistory] = useState([]);
  const [myHistoryLoading, setMyHistoryLoading] = useState(false);
  const [myHistoryError, setMyHistoryError] = useState('');

  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const flash = (type, text) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4000);
  };

  const fetchCases = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      setCases(await api.getStaffAppeals());
    } catch (err) {
      if (!silent) flash('error', err.message || 'Failed to load cases.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const fetchMyHistory = useCallback(async () => {
    setMyHistoryLoading(true);
    setMyHistoryError('');
    try {
      setMyHistory(await api.getStaffHistory());
    } catch (err) {
      setMyHistoryError(err.message || 'Could not load your history.');
    } finally {
      setMyHistoryLoading(false);
    }
  }, []);

  const fetchNotifications = useCallback(async (showSpinner = false) => {
    if (showSpinner) setNotifLoading(true);
    try {
      setNotifications(await api.getNotifications());
    } catch {} finally {
      if (showSpinner) setNotifLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) { navigate('/login'); return; }
    if (user.role === 'student') { navigate('/student'); return; }
    if (user.role === 'admin') { navigate('/admin'); return; }

    fetchCases();
    fetchNotifications(true);

    const timer = setInterval(() => {
      fetchNotifications(false);
      fetchCases(true);
    }, POLL_MS);
    return () => clearInterval(timer);
    
  }, []); 

  
  const openProof = async (appealId) => {
    try {
      const blob = await api.getProofOfPayment(appealId);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      flash('error', err.message || 'Could not open the document.');
    }
  };

  const handleProcess = async (c, decision) => {
    const comment = (comments[c.id] || '').trim();

    if (decision === 'reject' && !comment) {
      return flash('error', 'Please add a comment explaining why you are rejecting this appeal.');
    }

    if (!window.confirm(`Are you sure you want to ${decision} the ${c.module_name} appeal from ${c.studentName}?`)) return;

    setProcessingId(c.id);
    try {
      await api.processAppeal(c.id, decision, comment);
      
      const done = decision === 'approve' ? 'approved' : 'rejected';
      flash('success', `Appeal ${done} successfully.`);
      setComments((prev) => ({ ...prev, [c.id]: '' }));
      setCases((list) => list.filter((x) => x.id !== c.id));
      setMyHistory([]);
      closeDetails();
    } catch (err) {
      flash('error', err.message || 'Could not record your decision.');
    } finally {
      setProcessingId(null);
    }
  };

  const openDetails = async (c) => {
    setDetailCase(c);
    setCaseHistory([]);
    setCaseHistoryError('');
    setCaseHistoryLoading(true);
    try {
      setCaseHistory(await api.getAppealHistory(c.id));
    } catch (err) {
      setCaseHistoryError(err.message || 'Could not load the history.');
    } finally {
      setCaseHistoryLoading(false);
    }
  };

  const closeDetails = () => setDetailCase(null);

  const handleOpenNotification = async (n) => {
    if (!n.is_read) {
      setNotifications((list) => list.map((x) => (x.id === n.id ? { ...x, is_read: 1 } : x)));
      try { await api.markNotificationRead(n.id); } catch { fetchNotifications(false); }
    }
    if (n.appeal_id) {
      setActiveTab('pending');
      const c = cases.find((x) => x.id === n.appeal_id);
      if (c) openDetails(c);
    }
  };

  const handleMarkAllRead = async () => {
    setNotifications((list) => list.map((x) => ({ ...x, is_read: 1 })));
    try { await api.markAllNotificationsRead(); } catch { fetchNotifications(false); }
  };

  const switchTab = (tab) => {
    setActiveTab(tab);
    setBanner(null);
    if (tab === 'pending') fetchCases(true);
    if (tab === 'history' && myHistory.length === 0) fetchMyHistory();
    if (tab === 'notifications') fetchNotifications(false);
  };

  const handleLogout = () => {
    localStorage.clear();
    navigate('/login');
  };

  if (!user || user.role === 'student' || user.role === 'admin') return null;

  const q = search.trim().toLowerCase();
  const visibleCases = q
    ? cases.filter((c) => {
        const text = `${c.studentName || ''} ${c.module_name || ''} ${c.department || ''}`.toLowerCase();
        return text.includes(q);
      })
    : cases;

  return (
    <div className="dashboard-page">
      <aside className="sidebar">
        <div className="sidebar-header">
          <h2>MUBAS</h2>
          <p>{formatRole(user.role)}</p>
        </div>
        <nav>
          <button className={`nav-item ${activeTab === 'pending' ? 'active' : ''}`} onClick={() => switchTab('pending')}>
            Pending Cases {cases.length > 0 && <span className="notif-badge">{cases.length}</span>}
          </button>
          <button className={`nav-item ${activeTab === 'history' ? 'active' : ''}`} onClick={() => switchTab('history')}>
            My History
          </button>
          <button className={`nav-item ${activeTab === 'notifications' ? 'active' : ''}`} onClick={() => switchTab('notifications')}>
            Notifications {unreadCount > 0 && <span className="notif-badge">{unreadCount}</span>}
          </button>
        </nav>
        <button className="logout-button" onClick={handleLogout}>Logout</button>
      </aside>

      <main className="dashboard-content">
        <header className="dashboard-header">
          <div>
            <h1>Staff Portal</h1>
            <p>Review and process cases assigned to your office.</p>
          </div>
          <div className="user-info">{user.name}</div>
        </header>

        {banner && <div className={banner.type === 'success' ? 'success-msg' : 'error-msg'}>{banner.text}</div>}

        {activeTab === 'pending' && (
          <div className="dispute-table-container">
            <div className="notif-header">
              <h2 className="section-title">Cases Waiting at Your Stage</h2>
              <input
                type="search"
                placeholder="Search student or module"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ padding: '8px 12px', border: '1px solid #cbd5e0', borderRadius: '8px' }}
              />
            </div>

            {loading ? <p>Loading cases…</p> : visibleCases.length === 0 ? <p>No pending cases.</p> : (
              <table className="dispute-table">
                <thead>
                  <tr>
                    <th>Submitted</th>
                    <th>Student</th>
                    <th>Module</th>
                    <th>Reason</th>
                    {}
                    {canViewPayment && <th>Document</th>}
                    <th>Decision</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleCases.map((c) => (
                    <tr key={c.id}>
                      <td>{fmtDate(c.created_at)}</td>
                      <td>{c.studentName}</td>
                      <td>{c.module_name}</td>
                      <td>
                        {c.reason}
                        <div>
                          <button className="link-button" onClick={() => openDetails(c)}>View history</button>
                        </div>
                      </td>
                      {}
                      {canViewPayment && (
                        <td>
                          <button className="link-button" onClick={() => openProof(c.id)}>View File</button>
                        </td>
                      )}
                      <td>
                        <input
                          type="text"
                          placeholder="Comment (required to reject)"
                          value={comments[c.id] || ''}
                          onChange={(e) => setComments((prev) => ({ ...prev, [c.id]: e.target.value }))}
                          style={{ width: '100%', marginBottom: '8px', padding: '6px', border: '1px solid #cbd5e0', borderRadius: '4px' }}
                        />
                        <div className="action-group">
                          <button onClick={() => handleProcess(c, 'approve')} className="small-action-button" style={{ backgroundColor: '#1e7a3a' }} disabled={processingId === c.id}>Approve</button>
                          <button onClick={() => handleProcess(c, 'reject')} className="small-action-button" style={{ backgroundColor: '#b3261e' }} disabled={processingId === c.id}>Reject</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeTab === 'history' && (
          <div className="dispute-table-container">
            <h2 className="section-title">Cases I Have Processed</h2>
            {myHistoryLoading ? <p>Loading your history…</p> : myHistoryError ? <div className="error-msg">{myHistoryError}</div> : myHistory.length === 0 ? <p>You have not processed any cases yet.</p> : (
              <table className="dispute-table">
                <thead>
                  <tr><th>Date</th><th>Student</th><th>Department</th><th>Module</th><th>My Decision</th><th>My Comment</th><th>Case Status Now</th></tr>
                </thead>
                <tbody>
                  {myHistory.map((h, i) => (
                    <tr key={h.id || i}>
                      <td>{fmtDateTime(h.created_at)}</td>
                      <td>{h.studentName}</td>
                      <td>{h.department}</td>
                      <td>{h.module_name}</td>
                      <td>{formatDecision(h.action)}</td>
                      <td>{h.comment || '—'}</td>
                      <td><span className={getStatusClass(h.current_stage)}>{formatStage(h.current_stage)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeTab === 'notifications' && (
          <div className="dispute-table-container">
            <div className="notif-header">
              <h2 className="section-title">Notifications</h2>
              {unreadCount > 0 && <button className="link-button" onClick={handleMarkAllRead}>Mark all as read</button>}
            </div>
            {notifLoading ? <p>Loading…</p> : notifications.length === 0 ? <p>No notifications yet.</p> : (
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

      {detailCase && (
        <div className="modal-overlay" onClick={closeDetails}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h3>{detailCase.module_name} appeal</h3>
            <p className="modal-sub">Student: <strong>{detailCase.studentName}</strong><br />Submitted {fmtDate(detailCase.created_at)}</p>
            <p><strong>Reason:</strong> {detailCase.reason}</p>
            {}
            {canViewPayment && (
              <p>
                <button className="link-button" onClick={() => openProof(detailCase.id)}>View proof of payment</button>
              </p>
            )}

            <h4 className="subsection-title">History of this appeal</h4>
            {caseHistoryLoading ? <p>Loading history…</p> : caseHistoryError ? <div className="error-msg">{caseHistoryError}</div> : caseHistory.length === 0 ? <p>No earlier actions recorded.</p> : (
              <ol className="timeline">
                {caseHistory.map((h, i) => (
                  <li key={h.id || i} className="timeline-item">
                    <div className="timeline-dot" />
                    <div className="timeline-body">
                      <strong>{h.action}</strong>
                      <div className="timeline-meta">{h.actor_role ? `${formatRole(h.actor_role)} · ` : ''}{fmtDateTime(h.created_at)}</div>
                      {h.comment && <p className="timeline-comment">{h.comment}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <div className="form-actions" style={{ marginTop: '20px' }}>
              <button type="button" className="cancel-button" onClick={closeDetails}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}