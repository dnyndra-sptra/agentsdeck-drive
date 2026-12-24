import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { api, ApiError, errorMessage } from '../lib/api';
import { LogoMark } from './FileIcon';
import { inputCls, Spinner } from './ui';

export function AuthScreen({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needTotp, setNeedTotp] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (needTotp) codeRef.current?.focus();
    else pwRef.current?.focus();
  }, [needTotp, recovery]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await api('/api/auth/login', {
        method: 'POST',
        body: { password, code: needTotp ? code : undefined },
      });
      onSuccess();
    } catch (err) {
      setBusy(false);
      setCode('');
      if (err instanceof ApiError && err.status === 401 && (err.data as { totpRequired?: boolean } | null)?.totpRequired) {
        setNeedTotp(true);
        setError(null);
        return;
      }
      setError(errorMessage(err));
      setShake((s) => s + 1);
      setTimeout(() => {
        if (needTotp) codeRef.current?.focus();
        else pwRef.current?.focus();
      }, 30);
    }
  }

  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-panel px-4 py-10">
      <div className="w-full max-w-[356px]">
        <div className="mb-6 flex flex-col items-center text-center">
          <LogoMark size={42} />
          <h1 className="mt-3 text-[17px] font-semibold tracking-[-0.015em] text-ink">AgentsDeck Drive</h1>
          <p className="mt-0.5 text-[12px] text-muted">Penyimpanan berkas pribadi</p>
        </div>

        <form
          key={shake}
          onSubmit={submit}
          className={`${shake ? 'anim-shake' : ''} rounded-[10px] border border-line bg-canvas p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_16px_40px_-24px_rgba(0,0,0,0.25)]`}
        >
          <div className="mb-1 flex items-center gap-1.5 text-[12px] font-medium text-muted">
            <KeyRound size={13} />
            <span>{recovery ? 'Kode pemulihan' : 'Kata sandi'}</span>
          </div>
          <div className="relative">
            <input
              ref={pwRef}
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="Masukkan kata sandi"
              className={`${inputCls} h-9 pr-9 text-[13.5px]`}
              autoCapitalize="none"
              spellCheck={false}
            />
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
              className="absolute right-1 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[5px] text-faint hover:bg-hover hover:text-ink"
            >
              {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>

          {needTotp && (
            <div className="mt-4 anim-slide-up">
              <div className="mb-1 flex items-center justify-between text-[12px] font-medium text-muted">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck size={13} />
                  {recovery ? 'Kode pemulihan' : 'Kode autentikator'}
                </span>
                <button
                  type="button"
                  className="text-[11.5px] font-normal text-accent hover:underline"
                  onClick={() => {
                    setRecovery((v) => !v);
                    setCode('');
                  }}
                >
                  {recovery ? 'Pakai kode 6 digit' : 'Pakai kode pemulihan'}
                </button>
              </div>
              <input
                ref={codeRef}
                value={code}
                onChange={(e) => {
                  if (recovery) setCode(e.target.value.toUpperCase());
                  else setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                }}
                inputMode={recovery ? 'text' : 'numeric'}
                autoComplete="one-time-code"
                placeholder={recovery ? 'XXXX-XXXX' : '000000'}
                maxLength={recovery ? 12 : 6}
                className={`${inputCls} h-9 ${recovery ? 'font-mono tracking-[0.08em]' : 'tnum tracking-[0.32em]'} text-[14px]`}
                spellCheck={false}
                autoCapitalize="characters"
              />
            </div>
          )}

          {error && (
            <p role="alert" className="mt-3 rounded-[6px] bg-danger-soft px-2.5 py-2 text-[12px] text-danger">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || !password || (needTotp && code.length < 6 && !recovery)}
            className="mt-5 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[7px] bg-accent text-[13px] font-semibold text-accent-ink transition-[filter] hover:brightness-105 disabled:opacity-45"
          >
            {busy ? <Spinner size={15} /> : null}
            {busy ? 'Memeriksa…' : 'Masuk'}
            {!busy && <ArrowRight size={14} />}
          </button>
        </form>

        <p className="mt-5 text-center text-[11.5px] leading-relaxed text-faint">
          Ruang penyimpanan pribadi. Koneksi dienkripsi dan dilindungi HTTPS.
        </p>
      </div>
    </div>
  );
}
