import { useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { login, register, type AuthUser } from './api'
export function AuthPage({
  onAuthenticated,
  save,
}: {
  save: boolean
  onAuthenticated: (user: AuthUser) => void
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [identifier, setIdentifier] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    if (mode === 'register' && password !== confirm) {
      setError('Password confirmation does not match.')
      return
    }
    setBusy(true)
    try {
      onAuthenticated(
        mode === 'login'
          ? await login(identifier, password)
          : await register(name, username, email, password),
      )
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Authentication failed.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="auth">
      <h2>{mode === 'login' ? 'Sign in' : 'Create account'}</h2>
      <p>
        {save
          ? 'Continue to save this chat to your history in this browser.'
          : 'History is local to this browser. Temporary chats stay unsaved until you choose Save this chat.'}
      </p>
      <form onSubmit={submit}>
        {mode === 'register' && (
          <>
            <label>
              FULL NAME
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                required
              />
            </label>
            <label>
              USERNAME
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                required
              />
            </label>
            <label>
              EMAIL
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
              />
            </label>
          </>
        )}
        {mode === 'login' && (
          <label>
            USERNAME OR EMAIL
            <input
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              autoComplete="username"
              required
            />
          </label>
        )}
        <label>
          PASSWORD (10+ CHARACTERS)
          <div className="password-field">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={10}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label="Toggle password visibility"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </label>
        {mode === 'register' && (
          <>
            <label>
              CONFIRM PASSWORD
              <input
                autoComplete="new-password"
                type={showPassword ? 'text' : 'password'}
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                minLength={10}
                required
              />
            </label>
          </>
        )}
        {error && <div role="alert">{error}</div>}
        <button className="auth-submit" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
      </form>
      <button
        disabled={busy}
        className="auth-switch"
        onClick={() => {
          setMode(mode === 'login' ? 'register' : 'login')
          setError('')
        }}
      >
        {mode === 'login' ? 'Create an account' : 'Already registered? Sign in'}
      </button>
    </div>
  )
}
