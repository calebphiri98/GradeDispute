import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../api';
import { FiMail, FiLock } from 'react-icons/fi';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const data = await api.login(email, password);
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));

      if (data.user.role === 'student') navigate('/student');
      else if (data.user.role === 'admin') navigate('/admin');
      else navigate('/staff'); 
      
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="auth-wrapper">
      {}
      <div className="auth-left">
        <div className="auth-left-content">
          <img src="/mubas-logo.png" alt="MUBAS Logo" className="mubas-logo" />
          
          {}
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
          <h2>Login</h2>
          <p className="subtitle">Enter your credentials to access your account</p>
          
          {error && <div className="error-msg">{error}</div>}
          
          <form onSubmit={handleLogin}>
            <div className="form-field">
              <label>Email Address</label>
              <div className="input-group">
                <FiMail className="input-icon" />
                <input 
                  type="email" 
                  placeholder="Enter your email" 
                  value={email} 
                  onChange={e => setEmail(e.target.value)} 
                  required 
                />
              </div>
            </div>

            <div className="form-field">
              <label>Password</label>
              <div className="input-group">
                <FiLock className="input-icon" />
                <input 
                  type="password" 
                  placeholder="Enter your password" 
                  value={password} 
                  onChange={e => setPassword(e.target.value)} 
                  required 
                />
              </div>
            </div>

            <a href="/#" className="forgot-password">Forgot password?</a>

            <button type="submit" className="auth-btn">Login</button>
          </form>

          <p className="auth-switch">
            Don't have an account? <Link to="/register">Register</Link>
          </p>
        </div>
      </div>
    </div>
  );
}