import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';

const OVERDUE_DAYS = 14;
const NOTIFICATION_POLL_MS = 30000;

const STAGE_LABELS = {
  PENDING_PAYMENT: 'Awaiting Payment',
  WITH_HOD: 'With HoD',
  WITH_LECTURER: 'Being Remarked',
  WITH_DEAN: 'With Dean',
  WITH_VC: 'With Vice Chancellor',
  WITH_ICT: 'Grade Update (ICT)',
  COMPLETED: 'Completed',
  REJECTED: 'Rejected',
};

const STAFF_ROLES = [
  { value: 'accounts', label: 'Accounts Officer' },
  { value: 'hod', label: 'Head of Department' },
  { value: 'lecturer', label: 'Lecturer' },
  { value: 'dean', label: 'Executive Dean' },
  { value: 'vc', label: 'Vice Chancellor' },
  { value: 'ict', label: 'ICT Officer' },
];
const roleLabel = (r) => STAFF_ROLES.find((x) => x.value === r)?.label || (r === 'student' ? 'Student' : r || '');

const OUTCOMES = [
  { value: 'approved', label: 'Decision Overturned (Appeal Approved)' },
  { value: 'rejected', label: 'Original Decision Upheld (Appeal Rejected)' },
];
const outcomeLabel = (v) => OUTCOMES.find((o) => o.value === v)?.label || v;

const formatStage = (stage = '') => STAGE_LABELS[stage] || stage.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
const stageGroup = (stage) => stage === 'COMPLETED' ? 'COMPLETED' : stage === 'REJECTED' ? 'REJECTED' : 'PENDING';
const stageClass = (stage) => stage === 'COMPLETED' ? 'resolved' : stage === 'REJECTED' ? 'rejected' : 'under-review';

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString() : '');
const fmtDateTime = (d) => (d ? new Date(d).toLocaleString() : '');
const daysBetween = (a, b) => Math.max(0, (new Date(b) - new Date(a)) / 86400000);

const countBy = (list, keyFn) => {
  const map = {};
  list.forEach((item) => {
    const key = keyFn(item) || 'Unknown';
    map[key] = (map[key] || 0) + 1;
  });
  return Object.entries(map).sort((a, b) => b[1] - a[1]);
};

const csvSafe = (v) => { const s = String(v ?? ''); return /^[=+\-@]/.test(s) ? `'${s}` : s; };

function Bars({ rows, emptyText = 'No data yet.' }) {
  if (rows.length === 0) return <p>{emptyText}</p>;
  const max = Math.max(...rows.map((r) => r[1]), 1);
  return (
    <ul className="bar-list">
      {rows.map(([label, value]) => (
        <li key={label} className="bar-row">
          <span className="bar-label">{label}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${(value / max) * 100}%` }} /></span>
          <span className="bar-value">{value}</span>
        </li>
      ))}
    </ul>
  );
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem('user') || 'null');

  const [activeTab, setActiveTab] = useState('reports');
  const [banner, setBanner] = useState(null);
  const [loading, setLoading] = useState(true);

  const [pendingUsers, setPendingUsers] = useState([]);
  const [roleChoices, setRoleChoices] = useState({});
  const [reports, setReports] = useState({ allAppeals: [] });
  const [windowDates, setWindowDates] = useState({ startDate: '', endDate: '' });

  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [detailAppeal, setDetailAppeal] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [outcome, setOutcome] = useState('');
  const [committeeComment, setCommitteeComment] = useState('');
  const [saving, setSaving] = useState(false);

  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const flash = (type, text) => { setBanner({ type, text }); setTimeout(() => setBanner(null), 4000); };

  const loadAll = useCallback(async () => {
    const [usersRes, reportsRes, windowRes] = await Promise.allSettled([
      api.getPendingUsers(), api.getAdminReports(), api.getAdminAppealWindow()
    ]);
    if (usersRes.status === 'fulfilled') setPendingUsers(usersRes.value || []);
    if (reportsRes.status === 'fulfilled') setReports({ ...reportsRes.value, allAppeals: reportsRes.value?.allAppeals || [] });
    else flash('error', 'Could not load reports.');
    if (windowRes.status === 'fulfilled' && windowRes.value) {
      const w = windowRes.value;
      setWindowDates({
        startDate: w.start_date ? String(w.start_date).split('T')[0] : '',
        endDate: w.end_date ? String(w.end_date).split('T')[0] : '',
      });
    }
    setLoading(false);
  }, []);

  const fetchNotifications = useCallback(async (showSpinner = false) => {
    if (showSpinner) setNotifLoading(true);
    try { setNotifications(await api.getNotifications()); } catch {} finally { if (showSpinner) setNotifLoading(false); }
  }, []);

    useEffect(() => {
    if (!user || user.role !== 'admin') { 
      navigate('/login'); 
      return; 
    }
    loadAll();
    fetchNotifications(true);
    const timer = setInterval(() => fetchNotifications(false), NOTIFICATION_POLL_MS);
    return () => clearInterval(timer);
    
  }, []); 

  const allAppeals = reports.allAppeals || [];

  const departments = useMemo(() => [...new Set(allAppeals.map((a) => a.department).filter(Boolean))].sort(), [allAppeals]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allAppeals.filter((a) => {
      if (stageFilter !== 'ALL' && stageGroup(a.current_stage) !== stageFilter) return false;
      if (deptFilter !== 'ALL' && a.department !== deptFilter) return false;
      if (dateFrom && new Date(a.created_at) < new Date(dateFrom)) return false;
      if (dateTo) { 
        const end = new Date(dateTo); 
        end.setHours(23, 59, 59, 999); 
        if (new Date(a.created_at) > end) return false; 
      }
      
      
      if (q) {
        const text = `${a.studentName || ''} ${a.module_name || ''} ${a.department || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [allAppeals, search, stageFilter, deptFilter, dateFrom, dateTo]);

  const summary = useMemo(() => ({
    total: filtered.length,
    pending: filtered.filter((a) => stageGroup(a.current_stage) === 'PENDING').length,
    completed: filtered.filter((a) => a.current_stage === 'COMPLETED').length,
    rejected: filtered.filter((a) => a.current_stage === 'REJECTED').length,
  }), [filtered]);

  const byDepartmentTable = useMemo(() => {
    const map = {};
    filtered.forEach((a) => {
      const d = a.department || 'Unknown';
      map[d] = map[d] || { total: 0, pending: 0, completed: 0, rejected: 0 };
      map[d].total += 1;
      const g = stageGroup(a.current_stage);
      if (g === 'PENDING') map[d].pending += 1;
      if (g === 'COMPLETED') map[d].completed += 1;
      if (g === 'REJECTED') map[d].rejected += 1;
    });
    return Object.entries(map).sort((a, b) => b[1].total - a[1].total);
  }, [filtered]);

  const quality = useMemo(() => {
    const total = allAppeals.length;
    const pending = allAppeals.filter((a) => stageGroup(a.current_stage) === 'PENDING');
    const completed = allAppeals.filter((a) => a.current_stage === 'COMPLETED');
    const rejected = allAppeals.filter((a) => a.current_stage === 'REJECTED');
    const closed = [...completed, ...rejected].filter((a) => a.completed_at);
    const avgDays = closed.length ? closed.reduce((sum, a) => sum + daysBetween(a.created_at, a.completed_at), 0) / closed.length : null;
    const overdue = pending.filter((a) => daysBetween(a.created_at, new Date()) > OVERDUE_DAYS);
    const overturned = allAppeals.filter((a) => a.further_appeal_outcome === 'approved').length;
    const furtherRecorded = allAppeals.filter((a) => a.further_appeal_outcome).length;

    return {
      total,
      completionRate: total ? Math.round((completed.length / total) * 100) : 0,
      rejectionRate: total ? Math.round((rejected.length / total) * 100) : 0,
      avgDays, overdue, overturned, furtherRecorded,
      byDept: countBy(allAppeals, (a) => a.department),
      byModule: countBy(allAppeals, (a) => a.module_name).slice(0, 5),
      pendingByStage: countBy(pending, (a) => formatStage(a.current_stage)),
    };
  }, [allAppeals]);

  const handleApproveUser = async (u) => {
    const role = roleChoices[u.id] || u.role;
    if (!role) return flash('error', 'Please select a role.');
    if (!window.confirm(`Approve ${u.name} as ${roleLabel(role)}?`)) return;
    try {
      await api.approveUser(u.id, role);
      flash('success', `${u.name} has been approved.`);
      setPendingUsers((list) => list.filter((x) => x.id !== u.id));
    } catch (err) { flash('error', err.message || 'Could not approve.'); }
  };

  const handleSaveWindow = async (e) => {
    e.preventDefault();
    if (windowDates.endDate < windowDates.startDate) return flash('error', 'Closing date must be after opening date.');
    try {
      await api.setAppealWindow(windowDates.startDate, windowDates.endDate);
      flash('success', 'Appeal window updated.');
    } catch (err) { flash('error', err.message || 'Could not update window.'); }
  };

  const openDetails = async (appeal) => {
    setDetailAppeal(appeal);
    setHistory([]); setHistoryError(''); setOutcome(''); setCommitteeComment(''); setHistoryLoading(true);
    try { setHistory(await api.getAppealHistory(appeal.id)); } catch (err) { setHistoryError(err.message); } finally { setHistoryLoading(false); }
  };
  const closeDetails = () => setDetailAppeal(null);

  const handleFurtherAppeal = async (e) => {
    e.preventDefault(); if (!detailAppeal) return; setSaving(true);
    try {
      await api.recordFurtherAppeal(detailAppeal.id, outcome, committeeComment.trim());
      flash('success', 'Committee outcome recorded.'); closeDetails(); loadAll();
    } catch (err) { flash('error', err.message || 'Could not record outcome.'); } finally { setSaving(false); }
  };

  const exportCsv = () => {
    const header = ['Date', 'Student', 'Department', 'Module', 'Current stage', 'Committee Outcome'];
    const rows = filtered.map((a) => [fmtDate(a.created_at), a.studentName, a.department, a.module_name, formatStage(a.current_stage), a.further_appeal_outcome ? outcomeLabel(a.further_appeal_outcome) : '']);
    const csv = [header, ...rows].map((r) => r.map((v) => `"${csvSafe(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `report-${new Date().toISOString().slice(0, 10)}.csv`; link.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenNotification = async (n) => {
    if (!n.is_read) {
      setNotifications((list) => list.map((x) => (x.id === n.id ? { ...x, is_read: 1 } : x)));
      try { await api.markNotificationRead(n.id); } catch { fetchNotifications(false); }
    }
    if (n.appeal_id) {
      const appeal = allAppeals.find((a) => a.id === n.appeal_id);
      if (appeal) { setActiveTab('monitor'); openDetails(appeal); }
    }
  };

  const handleMarkAllRead = async () => {
    setNotifications((list) => list.map((x) => ({ ...x, is_read: 1 })));
    try { await api.markAllNotificationsRead(); } catch { fetchNotifications(false); }
  };

  const handleLogout = () => { localStorage.clear(); navigate('/login'); };

  if (!user || user.role !== 'admin') return null;

  const canRecordFurther = detailAppeal && stageGroup(detailAppeal.current_stage) !== 'PENDING' && !detailAppeal.further_appeal_outcome;

  return (
    <div className="dashboard-page">
      <aside className="sidebar">
        <div className="sidebar-header"><h2>MUBAS</h2><p>Academic Administrator</p></div>
        <nav>
          <button className={`nav-item ${activeTab === 'reports' ? 'active' : ''}`} onClick={() => setActiveTab('reports')}>Reports & Overview</button>
          <button className={`nav-item ${activeTab === 'monitor' ? 'active' : ''}`} onClick={() => setActiveTab('monitor')}>Monitor Disputes</button>
          <button className={`nav-item ${activeTab === 'quality' ? 'active' : ''}`} onClick={() => setActiveTab('quality')}>Quality Indicators</button>
          <button className={`nav-item ${activeTab === 'staff' ? 'active' : ''}`} onClick={() => setActiveTab('staff')}>
            Pending Accounts {pendingUsers.length > 0 && <span className="notif-badge">{pendingUsers.length}</span>}
          </button>
          <button className={`nav-item ${activeTab === 'window' ? 'active' : ''}`} onClick={() => setActiveTab('window')}>Appeal Window</button>
          <button className={`nav-item ${activeTab === 'notifications' ? 'active' : ''}`} onClick={() => setActiveTab('notifications')}>
            Notifications {unreadCount > 0 && <span className="notif-badge">{unreadCount}</span>}
          </button>
        </nav>
        <button className="logout-button" onClick={handleLogout}>Logout</button>
      </aside>

      <main className="dashboard-content">
        <header className="dashboard-header">
          <div><h1>Administrator Dashboard</h1><p>Manage system configurations and monitor academic quality.</p></div>
          <div className="user-info">{user.name}</div>
        </header>

        {banner && <div className={banner.type === 'success' ? 'success-msg' : 'error-msg'}>{banner.text}</div>}
        {loading && <p>Loading…</p>}

        {!loading && activeTab === 'reports' && (
          <>
            <div className="summary-cards four">
              <div className="summary-card"><h3>Total Appeals</h3><p>{summary.total}</p></div>
              <div className="summary-card" style={{ borderLeftColor: '#e0a100' }}><h3>In Progress</h3><p>{summary.pending}</p></div>
              <div className="summary-card" style={{ borderLeftColor: '#1e7a3a' }}><h3>Completed</h3><p>{summary.completed}</p></div>
              <div className="summary-card" style={{ borderLeftColor: '#b3261e' }}><h3>Rejected</h3><p>{summary.rejected}</p></div>
            </div>

            <div className="dispute-table-container">
              <div className="notif-header">
                <h2 className="section-title">Appeals by Department</h2>
                <div className="no-print report-actions">
                  <button className="small-action-button" onClick={exportCsv} disabled={filtered.length === 0}>Export CSV</button>
                  <button className="small-action-button" onClick={() => window.print()}>Print / PDF</button>
                </div>
              </div>
              <table className="dispute-table">
                <thead><tr><th>Department</th><th>Total</th><th>In progress</th><th>Completed</th><th>Rejected</th></tr></thead>
                <tbody>
                  {byDepartmentTable.map(([dept, c]) => (
                    <tr key={dept}><td>{dept}</td><td>{c.total}</td><td>{c.pending}</td><td>{c.completed}</td><td>{c.rejected}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {!loading && activeTab === 'monitor' && (
          <div className="dispute-table-container">
            <h2 className="section-title">All Appeals ({filtered.length})</h2>
            <table className="dispute-table">
              <thead><tr><th>Date</th><th>Student</th><th>Department</th><th>Module</th><th>Current Stage</th><th></th></tr></thead>
              <tbody>
                {filtered.map((a) => (
                  <tr key={a.id}>
                    <td>{fmtDate(a.created_at)}</td>
                    <td>{a.studentName}</td>
                    <td>{a.department}</td>
                    <td>{a.module_name}</td>
                    <td>
                      <span className={`status ${stageClass(a.current_stage)}`}>{formatStage(a.current_stage)}</span>
                      {a.further_appeal_outcome && <div className="timeline-meta">Committee: {outcomeLabel(a.further_appeal_outcome)}</div>}
                    </td>
                    <td>
                      <button className="small-action-button" onClick={() => openDetails(a)}>
                        {stageGroup(a.current_stage) !== 'PENDING' && !a.further_appeal_outcome ? 'Record Outcome' : 'View details'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && activeTab === 'quality' && (
          <>
            <div className="summary-cards four">
              <div className="summary-card" style={{ borderLeftColor: '#1e7a3a' }}><h3>Completion Rate</h3><p>{quality.completionRate}%</p></div>
              <div className="summary-card" style={{ borderLeftColor: '#b3261e' }}><h3>Rejection Rate</h3><p>{quality.rejectionRate}%</p></div>
              <div className="summary-card" style={{ borderLeftColor: '#3b0764' }}><h3>Avg. Days to Resolve</h3><p>{quality.avgDays === null ? 'N/A' : quality.avgDays.toFixed(1)}</p></div>
              <div className="summary-card" style={{ borderLeftColor: '#e0a100' }}><h3>Overdue (&gt;{OVERDUE_DAYS} days)</h3><p>{quality.overdue.length}</p></div>
            </div>

            <div className="quality-grid">
              <div className="dispute-table-container"><h2 className="section-title">Appeals per Department</h2><Bars rows={quality.byDept} /></div>
              <div className="dispute-table-container"><h2 className="section-title">Modules with Most Appeals</h2><Bars rows={quality.byModule} /></div>
              <div className="dispute-table-container"><h2 className="section-title">Pending by Stage</h2><Bars rows={quality.pendingByStage} /></div>
              <div className="dispute-table-container"><h2 className="section-title">Further Appeals</h2><p>Recorded: <strong>{quality.furtherRecorded}</strong></p><p>Overturned: <strong>{quality.overturned}</strong></p></div>
            </div>
          </>
        )}

        {!loading && activeTab === 'staff' && (
          <div className="dispute-table-container">
            <h2 className="section-title">Pending Account Registrations</h2>
            {pendingUsers.length === 0 ? <p>No accounts waiting.</p> : (
              <table className="dispute-table">
                <thead><tr><th>Name</th><th>Email</th><th>ID Number</th><th>Role</th><th></th></tr></thead>
                <tbody>
                  {pendingUsers.map((u) => (
                    <tr key={u.id}>
                      <td>{u.name}</td><td>{u.email}</td><td>{u.id_number}</td>
                      <td>
                        <select value={roleChoices[u.id] ?? u.role ?? ''} onChange={(e) => setRoleChoices({ ...roleChoices, [u.id]: e.target.value })}>
                          <option value="">Select role</option>
                          {STAFF_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                        </select>
                      </td>
                      <td><button className="small-action-button" onClick={() => handleApproveUser(u)}>Approve</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {!loading && activeTab === 'window' && (
          <div className="dispute-form" style={{ maxWidth: '600px' }}>
            <div className="form-header"><h2>Set Appeal Window</h2><p>Students can only submit appeals between these dates.</p></div>
            <form onSubmit={handleSaveWindow}>
              <div className="form-field"><label>Opening date</label><input type="date" value={windowDates.startDate} onChange={(e) => setWindowDates({ ...windowDates, startDate: e.target.value })} required /></div>
              <div className="form-field"><label>Closing date</label><input type="date" min={windowDates.startDate} value={windowDates.endDate} onChange={(e) => setWindowDates({ ...windowDates, endDate: e.target.value })} required /></div>
              <div className="form-actions"><button type="submit" className="submit-button">Save Appeal Window</button></div>
            </form>
          </div>
        )}

        {activeTab === 'notifications' && (
          <div className="dispute-table-container">
            <div className="notif-header">
              <h2 className="section-title">Notifications</h2>
              {unreadCount > 0 && <button className="link-button" onClick={handleMarkAllRead}>Mark all as read</button>}
            </div>
            {notifLoading ? <p>Loading…</p> : notifications.length === 0 ? <p>No notifications.</p> : (
              <ul className="notif-list">
                {notifications.map((n) => (
                  <li key={n.id}><button className={`notif-item ${n.is_read ? '' : 'unread'}`} onClick={() => handleOpenNotification(n)}>
                    <span className="notif-message">{n.message}</span><span className="notif-time">{fmtDateTime(n.created_at)}</span>
                  </button></li>
                ))}
              </ul>
            )}
          </div>
        )}
      </main>

      {detailAppeal && (
        <div className="modal-overlay" onClick={closeDetails}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h3>{detailAppeal.module_name} appeal</h3>
            <p className="modal-sub">Student: <strong>{detailAppeal.studentName}</strong> · {detailAppeal.department}<br />Submitted {fmtDate(detailAppeal.created_at)} · <span className={`status ${stageClass(detailAppeal.current_stage)}`}>{formatStage(detailAppeal.current_stage)}</span></p>
            <h4 className="subsection-title">History</h4>
            {historyLoading ? <p>Loading…</p> : historyError ? <div className="error-msg">{historyError}</div> : history.length === 0 ? <p>No actions yet.</p> : (
              <ol className="timeline">
                {history.map((h, i) => (
                  <li key={h.id || i} className="timeline-item">
                    <div className="timeline-dot" />
                    <div className="timeline-body">
                      <strong>{h.action}</strong>
                      <div className="timeline-meta">{h.actor_role ? `${roleLabel(h.actor_role)} · ` : ''}{fmtDateTime(h.created_at)}</div>
                      {h.comment && <p className="timeline-comment">{h.comment}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {detailAppeal.further_appeal_outcome && <div className="info-note">Committee outcome: <strong>{outcomeLabel(detailAppeal.further_appeal_outcome)}</strong></div>}
            {canRecordFurther && (
              <form onSubmit={handleFurtherAppeal}>
                <h4 className="subsection-title">Record Committee Outcome</h4>
                <div className="form-field"><label>Outcome</label><select value={outcome} onChange={(e) => setOutcome(e.target.value)} required><option value="">Select...</option>{OUTCOMES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
                <div className="form-field"><label>Comment</label><textarea rows="3" value={committeeComment} onChange={(e) => setCommitteeComment(e.target.value)} required /></div>
                <div className="form-actions"><button type="button" className="cancel-button" onClick={closeDetails}>Cancel</button><button type="submit" className="submit-button" disabled={saving}>{saving ? 'Saving…' : 'Save outcome'}</button></div>
              </form>
            )}
            {!canRecordFurther && <div className="form-actions"><button type="button" className="cancel-button" onClick={closeDetails}>Close</button></div>}
          </div>
        </div>
      )}
    </div>
  );
}