import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../api';
import { FiMail, FiLock, FiUser, FiHash, FiEye, FiEyeOff } from 'react-icons/fi';


const STAFF_ROLES = [
  { value: 'accounts', label: 'Accounts Officer' },
  { value: 'hod', label: 'Head of Department' },
  { value: 'lecturer', label: 'Lecturer' },
  { value: 'dean', label: 'Executive Dean' },
  { value: 'vc', label: 'Vice Chancellor' },
  { value: 'ict', label: 'ICT Officer' },
];


const NEEDS_DEPARTMENT = ['hod', 'lecturer', 'dean'];

export default function Register() {
  const [accountType, setAccountType] = useState('student'); 
  const [name, setName] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [email, setEmail] = useState('');
  const [staffRole, setStaffRole] = useState('');
  const [department, setDepartment] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const isStaff = accountType === 'staff';

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');

    if (!email.trim().toLowerCase().endsWith('@mubas.ac.mw')) {
      return setError('Please use your MUBAS email address (@mubas.ac.mw).');
    }
    if (isStaff && !staffRole) {
      return setError('Please select your staff role.');
    }
    if (password.length < 8) {
      return setError('Password must be at least 8 characters long.');
    }
    if (password !== confirmPassword) {
      return setError('Passwords do not match.');
    }

    const payload = {
      name: name.trim(),
      email: email.trim(),
      password,
      role: isStaff ? staffRole : 'student',
      idNumber: idNumber.trim(), 
    };
    
    if (isStaff && NEEDS_DEPARTMENT.includes(staffRole)) {
      payload.department = department.trim();
    }

    setLoading(true);
    try {
      const res = await api.register(payload);
      setMessage(res.message);
      setTimeout(() => navigate('/login'), 4000);
    } catch (err) {
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-wrapper">
      {}
      <div className="auth-left">
        <div className="auth-left-content">
          <img src="/mubas-logo.png" alt="MUBAS Logo" className="mubas-logo" />
          <h2>Welcome to MUBAS</h2>
          <h3>Grade Dispute Resolution System</h3>
          <p>Submit, track and resolve grade disputes transparently for a fair and efficient academic experience.</p>
        </div>
        <div className="auth-footer">
          © 2026 MUBAS Grade Dispute Resolution
        </div>
      </div>

      {}
      <div className="auth-right">
        <div className="auth-form-box">
          <h2>Register</h2>
          <p className="subtitle">Create a new account</p>

          {error && <div className="error-msg" role="alert">{error}</div>}
          {message && <div className="success-msg" role="status">{message}</div>}

          <form onSubmit={handleRegister}>
            {}
            <div className="form-field">
              <label htmlFor="reg-type">I am registering as</label>
              <div className="input-group">
                <select
                  id="reg-type"
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value)}
                >
                  <option value="student">A student</option>
                  <option value="staff">A staff member</option>
                </select>
              </div>
            </div>

            {isStaff && (
              <>
                <div className="info-note">
                  Staff accounts must be approved by the Academic Administrator before you can log in.
                </div>
                <div className="form-field">
                  <label htmlFor="reg-role">Staff Role</label>
                  <div className="input-group">
                    <select
                      id="reg-role"
                      value={staffRole}
                      onChange={(e) => setStaffRole(e.target.value)}
                      required
                    >
                      <option value="">Select your role</option>
                      {STAFF_ROLES.map((r) => (
                        <option key={r.value} value={r.value}>{r.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}

            <div className="form-field">
              <label htmlFor="reg-name">Full Name</label>
              <div className="input-group">
                <FiUser className="input-icon" />
                <input
                  id="reg-name"
                  type="text"
                  placeholder="Enter your full name"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="reg-id">{isStaff ? 'Staff ID' : 'Student ID'}</label>
              <div className="input-group">
                <FiHash className="input-icon" />
                <input
                  id="reg-id"
                  type="text"
                  placeholder={isStaff ? 'Enter your staff ID' : 'e.g., BIS/23/001'}
                  value={idNumber}
                  onChange={(e) => setIdNumber(e.target.value)}
                  required
                />
              </div>
            </div>

            {isStaff && NEEDS_DEPARTMENT.includes(staffRole) && (
              <div className="form-field">
                <label htmlFor="reg-dept">Department / Faculty</label>
                <div className="input-group">
                  <input
                    id="reg-dept"
                    type="text"
                    className="no-icon"
                    placeholder="e.g., Computer Science and Information Systems"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            <div className="form-field">
              <label htmlFor="reg-email">Email Address</label>
              <div className="input-group">
                <FiMail className="input-icon" />
                <input
                  id="reg-email"
                  type="email"
                  placeholder="yourname@mubas.ac.mw"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="reg-password">Password</label>
              <div className="input-group">
                <FiLock className="input-icon" />
                <input
                  id="reg-password"
                  className="has-toggle"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="toggle-password"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  style={{ position: 'absolute', right: '15px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#888' }}
                >
                  {showPassword ? <FiEyeOff size={18} /> : <FiEye size={18} />}
                </button>
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="reg-confirm">Confirm Password</label>
              <div className="input-group">
                <FiLock className="input-icon" />
                <input
                  id="reg-confirm"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <button type="submit" className="auth-btn" style={{ marginTop: '15px' }} disabled={loading}>
              {loading ? 'Creating account…' : 'Register'}
            </button>
          </form>

          <p className="auth-switch">
            Already have an account? <Link to="/login">Login</Link>
          </p>
        </div>
      </div>
    </div>
  );
}