import React, { useState } from 'react';
import { AlertCircle, Lock } from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { Button, Card, Input } from '@/components/ui/primitives';

export const PinLoginPage: React.FC = () => {
  const { loginWithPin, logoutReason } = useAuth();
  const [username, setUsername] = useState('admin');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleDigitClick = (digit: string) => {
    if (pin.length < 6) {
      setPin((prev) => prev + digit);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\d{4,6}$/.test(pin)) {
      setError('Please enter a valid 4 to 6-digit PIN.');
      return;
    }
    setLoading(true);
    try {
      await loginWithPin(username.trim(), pin);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-blue-50 to-slate-100 p-4">
      <Card className="w-full max-w-md p-6 sm:p-8 shadow-lg">
        <div className="mb-6 text-center">
          <img
            src="/school-logo.jpg"
            alt="Anshul Vidhya Mandir Bhabra"
            className="mx-auto mb-3 h-16 w-16 rounded-xl object-contain"
          />
          <h1 className="text-xl font-bold text-slate-900">Anshul - CheckIn App</h1>
          <p className="mt-0.5 text-xs font-semibold text-amber-600">
            Anshul Vidhya Mandir Bhabra
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Daily Attendance Made Easy
          </p>
        </div>

        {logoutReason && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{logoutReason}</span>
          </div>
        )}

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Username / Mobile / Email
            </label>
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Security PIN (4–6 Digits)
            </label>
            <Input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              className="text-center text-lg tracking-[0.5em] font-mono"
              required
            />
          </div>

          {/* Touch-friendly Tablet/Desktop Keypad */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <Button
                key={digit}
                type="button"
                variant="outline"
                className="h-11 text-base font-semibold"
                onClick={() => handleDigitClick(digit)}
              >
                {digit}
              </Button>
            ))}
            <Button
              type="button"
              variant="secondary"
              className="h-11 text-xs"
              onClick={() => setPin('')}
            >
              Clear
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 text-base font-semibold"
              onClick={() => handleDigitClick('0')}
            >
              0
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="h-11 text-xs"
              onClick={() => setPin((p) => p.slice(0, -1))}
            >
              Back
            </Button>
          </div>

          <Button
            type="submit"
            className="w-full h-11"
            disabled={loading || pin.length < 4 || pin.length > 6}
          >
            <Lock className="h-4 w-4" />
            {loading ? 'Verifying PIN...' : 'Unlock Portal'}
          </Button>
        </form>
      </Card>
    </div>
  );
};
