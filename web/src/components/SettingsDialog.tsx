import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { Check, Copy, KeyRound, LogOut, Moon, ShieldCheck, Sun, X } from 'lucide-react';
import { useUi } from '../stores/ui';
import { api, errorMessage } from '../lib/api';
import { copyText } from '../lib/actions';
import { formatDate, formatRelative } from '../lib/format';
import type { AuthStatus, SessionInfo } from '../lib/types';
import { queryClient } from '../lib/query';
import { Btn, dialogContentCls, dialogOverlayCls, Field, inputCls, Spinner } from './ui';
import { toast } from '../stores/toasts';

type Tab = 'keamanan' | 'sesi' | 'tampilan' | 'pintasan';

const TABS: { id: Tab; label: string }[] = [
  { id: 'keamanan', label: 'Keamanan' },
  { id: 'sesi', label: 'Sesi' },
  { id: 'tampilan', label: 'Tampilan' },
  { id: 'pintasan', label: 'Pintasan' },
];

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-line px-5 py-4 last:border-b-0">
      <h3 className="text-[13px] font-semibold tracking-[-0.005em]">{title}</h3>
      {description && <p className="mt-0.5 text-[12px] leading-relaxed text-muted">{description}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function describeUa(ua: string): string {
  if (!ua) return 'Perangkat tidak dikenal';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} di ${os}` : browser;
}

function PasswordSection() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (next.length < 10) return setMsg({ kind: 'err', text: 'Kata sandi baru minimal 10 karakter.' });
    if (next !== confirm) return setMsg({ kind: 'err', text: 'Konfirmasi kata sandi tidak cocok.' });
    setBusy(true);
    try {
      await api('/api/auth/password', { method: 'POST', body: { current, next } });
      setCurrent('');
      setNext('');
      setConfirm('');
      setMsg({ kind: 'ok', text: 'Kata sandi diperbarui. Sesi di perangkat lain sudah dikeluarkan.' });
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
    } catch (e) {
      setMsg({ kind: 'err', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3">
      <Field label="Sandi saat ini">
        <input type="password" className={inputCls} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
      </Field>
      <Field label="Sandi baru">
        <input type="password" className={inputCls} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required />
      </Field>
      <Field label="Ulangi sandi baru">
        <input type="password" className={inputCls} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
      </Field>
      <div className="flex items-center gap-3 sm:col-span-3">
        <Btn tone="primary" type="submit" disabled={busy || !current || !next}>
          {busy && <Spinner size={13} />}
          Simpan kata sandi
        </Btn>
        {msg && <span className={`text-[12px] ${msg.kind === 'ok' ? 'text-success' : 'text-danger'}`}>{msg.text}</span>}
      </div>
    </form>
  );
}

function TotpSection({ status, onChanged }: { status: AuthStatus; onChanged: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [pw, setPw] = useState('');
  const [disabling, setDisabling] = useState(false);

  useEffect(() => {
    if (!setup) {
      setQr(null);
      return;
    }
    let alive = true;
    QRCode.toDataURL(setup.uri, { margin: 1, width: 176, errorCorrectionLevel: 'M', color: { dark: '#111827', light: '#ffffff' } })
      .then((url) => {
        if (alive) setQr(url);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [setup]);

  async function begin() {
    setErr(null);
    try {
      const res = await api<{ secret: string; uri: string }>('/api/auth/totp/setup', { method: 'POST', body: {} });
      setSetup(res);
    } catch (e) {
      setErr(errorMessage(e));
    }
  }

  async function enable(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setErr(null);
    setBusy(true);
    try {
      const res = await api<{ recoveryCodes: string[] }>('/api/auth/totp/enable', { method: 'POST', body: { code } });
      setCodes(res.recoveryCodes);
      setSetup(null);
      setCode('');
      onChanged();
    } catch (e2) {
      setErr(errorMessage(e2));
    } finally {
      setBusy(false);
    }
  }

  async function disable(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      await api('/api/auth/totp/disable', { method: 'POST', body: { password: pw } });
      setPw('');
      setDisabling(false);
      toast('success', '2FA dinonaktifkan');
      onChanged();
    } catch (e2) {
      setErr(errorMessage(e2));
    } finally {
      setBusy(false);
    }
  }

  if (codes) {
    return (
      <div className="rounded-[8px] border border-line bg-panel p-3.5">
        <div className="flex items-center gap-2 text-[12.5px] font-semibold text-success">
          <ShieldCheck size={15} /> 2FA aktif
        </div>
        <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
          Simpan kode pemulihan ini di tempat aman. Setiap kode hanya bisa dipakai sekali dan tidak akan ditampilkan lagi.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-[6px] border border-line bg-canvas p-3 font-mono text-[12.5px] tracking-wider sm:grid-cols-4">
          {codes.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <Btn icon={<Copy size={13} />} onClick={() => copyText(codes.join('\n'), 'Kode pemulihan disalin')}>
            Salin semua
          </Btn>
          <Btn tone="primary" onClick={() => setCodes(null)}>
            Saya sudah menyimpannya
          </Btn>
        </div>
      </div>
    );
  }

  if (status.totpEnabled) {
    return (
      <div>
        <div className="flex items-center gap-2 text-[12.5px]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--c-success)_14%,transparent)] px-2 py-0.5 text-[11.5px] font-semibold text-success">
            <Check size={12} /> Aktif
          </span>
          <span className="text-muted">Kode 6 digit dari aplikasi autentikator diminta setiap kali masuk.</span>
        </div>
        {disabling ? (
          <form onSubmit={disable} className="mt-3 flex flex-wrap items-end gap-2">
            <Field label="Konfirmasi kata sandi">
              <input type="password" className={inputCls} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required />
            </Field>
            <Btn type="submit" tone="danger" disabled={busy || !pw}>
              {busy && <Spinner size={13} />}
              Nonaktifkan 2FA
            </Btn>
            <Btn type="button" tone="ghost" onClick={() => setDisabling(false)}>
              Batal
            </Btn>
          </form>
        ) : (
          <Btn className="mt-3" onClick={() => setDisabling(true)} icon={<KeyRound size={13} />}>
            Nonaktifkan 2FA
          </Btn>
        )}
        {err && <p className="mt-2 text-[12px] text-danger">{err}</p>}
      </div>
    );
  }

  if (setup) {
    return (
      <div>
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="flex shrink-0 flex-col items-center rounded-[8px] border border-line bg-white p-2.5">
            {qr ? <img src={qr} alt="Kode QR untuk autentikator" width={176} height={176} /> : <Spinner className="m-10 text-muted" size={20} />}
          </div>
          <div className="min-w-0 flex-1">
            <ol className="list-decimal space-y-1.5 pl-4 text-[12px] leading-relaxed text-muted">
              <li>Buka aplikasi autentikator (Google Authenticator, Bitwarden, 1Password, dsb).</li>
              <li>Pindai kode QR di samping, atau masukkan kunci manual.</li>
              <li>Masukkan kode 6 digit yang muncul untuk menyelesaikan setup.</li>
            </ol>
            <div className="mt-2.5 flex items-center gap-1.5 rounded-[6px] border border-line bg-panel px-2.5 py-1.5">
              <code className="min-w-0 flex-1 break-all font-mono text-[12px] leading-relaxed tracking-[0.06em]">{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
              <button type="button" aria-label="Salin kunci" className="inline-flex h-6 w-6 items-center justify-center rounded-[5px] text-muted hover:bg-hover hover:text-ink" onClick={() => copyText(setup.secret, 'Kunci disalin')}>
                <Copy size={13} />
              </button>
            </div>
            <form onSubmit={enable} className="mt-3 flex items-end gap-2">
              <Field label="Kode verifikasi">
                <input
                  className={`${inputCls} w-[132px] tnum tracking-[0.28em]`}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  autoFocus
                />
              </Field>
              <Btn type="submit" tone="primary" disabled={busy || code.length !== 6}>
                {busy && <Spinner size={13} />}
                Verifikasi & aktifkan
              </Btn>
              <Btn type="button" tone="ghost" onClick={() => { setSetup(null); setCode(''); setErr(null); }}>
                Batal
              </Btn>
            </form>
            {err && <p className="mt-2 text-[12px] text-danger">{err}</p>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Btn tone="primary" icon={<ShieldCheck size={14} />} onClick={begin}>
          Aktifkan 2FA
        </Btn>
        <span className="text-[12px] text-muted">Autentikasi dua faktor berbasis TOTP (aplikasi autentikator).</span>
      </div>
      {err && <p className="mt-2 text-[12px] text-danger">{err}</p>}
    </div>
  );
}

function SessionsSection() {
  const q = useQuery({ queryKey: ['sessions'], queryFn: () => api<{ sessions: SessionInfo[] }>('/api/auth/sessions') });
  const [busyId, setBusyId] = useState<string | null>(null);

  async function revoke(id: string) {
    setBusyId(id);
    try {
      await api(`/api/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
    } catch (e) {
      toast('error', 'Gagal mencabut sesi', errorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  const sessions = q.data?.sessions || [];
  const others = sessions.filter((s) => !s.current);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[12px] text-muted">Perangkat yang sedang masuk ke akun ini.</p>
        {others.length > 0 && (
          <Btn
            size="sm"
            icon={<LogOut size={12} />}
            onClick={async () => {
              for (const s of others) await api(`/api/auth/sessions/${encodeURIComponent(s.id)}`, { method: 'DELETE' }).catch(() => {});
              queryClient.invalidateQueries({ queryKey: ['sessions'] });
              toast('success', 'Semua sesi lain dicabut');
            }}
          >
            Cabut semua sesi lain
          </Btn>
        )}
      </div>
      {q.isLoading ? (
        <div className="flex items-center gap-2 py-3 text-[12px] text-muted">
          <Spinner /> Memuat sesi…
        </div>
      ) : (
        <ul className="overflow-hidden rounded-[8px] border border-line">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-medium">
                  {describeUa(s.ua)}
                  {s.current && (
                    <span className="ml-2 rounded-full bg-[color-mix(in_srgb,var(--c-accent)_12%,transparent)] px-1.5 py-0.5 text-[10.5px] font-semibold text-accent">
                      Perangkat ini
                    </span>
                  )}
                </div>
                <div className="mt-0.5 truncate text-[11.5px] text-muted tnum">
                  {s.ip} · aktif {formatRelative(s.last_seen)} · dibuat {formatDate(s.created_at)}
                </div>
              </div>
              {!s.current && (
                <Btn size="sm" tone="ghost" disabled={busyId === s.id} onClick={() => revoke(s.id)} icon={busyId === s.id ? <Spinner size={12} /> : <LogOut size={12} />}>
                  Cabut
                </Btn>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const SHORTCUTS: [string[], string][] = [
  [['Ctrl', 'C'], 'Salin item terpilih'],
  [['Ctrl', 'X'], 'Potong item terpilih'],
  [['Ctrl', 'V'], 'Tempel ke folder ini'],
  [['Ctrl', 'A'], 'Pilih semua item'],
  [['F2'], 'Ganti nama item terpilih'],
  [['Delete'], 'Pindahkan ke Sampah'],
  [['Shift', 'Delete'], 'Hapus permanen'],
  [['Enter'], 'Buka folder / pratinjau berkas'],
  [['Backspace'], 'Naik satu tingkat'],
  [['Ctrl', 'Shift', 'N'], 'Folder baru'],
  [['Ctrl', 'K'], 'Cari berkas'],
  [['Esc'], 'Tutup dialog / batalkan pilihan'],
  [['↑', '↓'], 'Pindah antar item'],
];

function TampilanSection() {
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {(
        [
          { id: 'light' as const, label: 'Terang', icon: <Sun size={15} />, bg: '#f8f9fa', card: '#ffffff', line: '#e5e7eb' },
          { id: 'dark' as const, label: 'Gelap', icon: <Moon size={15} />, bg: '#121316', card: '#1a1c20', line: '#2a2d33' },
        ]
      ).map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => setTheme(opt.id)}
          className={`rounded-[8px] border p-2.5 text-left transition-colors ${theme === opt.id ? 'border-accent ring-2 ring-[color-mix(in_srgb,var(--c-accent)_22%,transparent)]' : 'border-line hover:bg-hover'}`}
        >
          <div className="flex items-center gap-2">
            <span className="flex h-11 w-full flex-col justify-center gap-1 rounded-[5px] border px-2" style={{ background: opt.bg, borderColor: opt.line }}>
              <span className="h-1.5 w-1/2 rounded-full" style={{ background: opt.line }} />
              <span className="h-4 w-full rounded-[3px]" style={{ background: opt.card, border: `1px solid ${opt.line}` }} />
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[12.5px] font-medium">
            {opt.icon}
            {opt.label}
            {theme === opt.id && <Check size={13} className="ml-auto text-accent" />}
          </div>
        </button>
      ))}
    </div>
  );
}

export function SettingsDialog() {
  const open = useUi((s) => s.settingsOpen);
  const setOpen = useUi((s) => s.setSettingsOpen);
  const [tab, setTab] = useState<Tab>('keamanan');
  const auth = useQuery({ queryKey: ['auth'], queryFn: () => api<AuthStatus>('/api/auth/status') });
  const status = auth.data;

  useEffect(() => {
    if (open) {
      void auth.refetch();
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className={dialogOverlayCls} />
        <Dialog.Content className={`${dialogContentCls} max-w-[600px] p-0`}>
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <Dialog.Title className="text-[14px] font-semibold tracking-[-0.01em]">Pengaturan</Dialog.Title>
            <Dialog.Close asChild>
              <button type="button" aria-label="Tutup" className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-muted hover:bg-hover hover:text-ink">
                <X size={16} />
              </button>
            </Dialog.Close>
          </div>
          <div className="flex gap-1 border-b border-line bg-panel px-3 py-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`h-7 rounded-[6px] px-2.5 text-[12.5px] font-medium transition-colors ${tab === t.id ? 'bg-elevated text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-muted hover:bg-hover hover:text-ink'}`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="max-h-[min(68dvh,560px)] overflow-y-auto">
            {tab === 'keamanan' && status && (
              <>
                <Section title="Kata sandi" description="Gunakan kata sandi panjang yang unik untuk akses ini. Mengganti sandi akan mengeluarkan sesi di perangkat lain.">
                  <PasswordSection />
                </Section>
                <Section title="Autentikasi dua faktor (2FA)" description="Lapisan keamanan tambahan saat masuk menggunakan aplikasi autentikator.">
                  <TotpSection status={status} onChanged={() => queryClient.invalidateQueries({ queryKey: ['auth'] })} />
                </Section>
              </>
            )}
            {tab === 'sesi' && (
              <Section title="Sesi aktif">
                <SessionsSection />
              </Section>
            )}
            {tab === 'tampilan' && (
              <Section title="Tema antarmuka" description="Preferensi ini tersimpan di perangkat ini.">
                <TampilanSection />
              </Section>
            )}
            {tab === 'pintasan' && (
              <Section title="Pintasan keyboard" description="Bekerja saat fokus berada di daftar berkas.">
                <ul className="grid gap-y-1.5 sm:grid-cols-2 sm:gap-x-8">
                  {SHORTCUTS.map(([keys, label]) => (
                    <li key={label} className="flex items-center justify-between gap-3 text-[12.5px]">
                      <span className="text-muted">{label}</span>
                      <span className="flex shrink-0 items-center gap-1">
                        {keys.map((k) => (
                          <kbd key={k} className="inline-flex h-[19px] min-w-[19px] items-center justify-center rounded-[4px] border border-line bg-panel px-1 font-sans text-[10.5px] font-medium text-ink">
                            {k}
                          </kbd>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-line bg-panel/60 px-5 py-2 text-[11px] text-faint">
            <span>AgentsDeck Drive v1.0.0</span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await api('/api/auth/logout', { method: 'POST', body: {} });
                } catch {
                  /* ignore */
                }
                setOpen(false);
                queryClient.setQueryData<AuthStatus>(['auth'], (old) => ({
                  ...(old ?? { hasPassword: true, totpEnabled: false }),
                  authenticated: false,
                }));
              }}
              className="inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[11.5px] font-medium text-muted hover:bg-danger-soft hover:text-danger"
            >
              <LogOut size={12} /> Keluar
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
