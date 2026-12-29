import { Alert, Box, Button, Paper, Stack, TextField, Typography } from '@mui/material';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, apiRequest } from '../api/client';
import { useAuth } from '../auth/AuthContext';

export function ChangePasswordPage() {
  const { user, clearMustResetPw } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);

    try {
      await apiRequest<void>('/auth/me/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      clearMustResetPw();
      navigate('/projects', { replace: true });
    } catch (caught) {
      setError(caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'Could not change the password.');
    } finally {
      setPending(false);
    }
  }

  return (
    <Box component="main" sx={{ maxWidth: 460, mx: 'auto', p: 3 }}>
      <Paper sx={{ p: 4 }}>
        <Typography variant="h1" sx={{ mb: 1 }}>Set a new password</Typography>
        {user?.mustResetPw && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Your account still uses a temporary password.
          </Typography>
        )}

        <Stack component="form" spacing={2} onSubmit={handleSubmit}>
          <TextField
            id="current-password"
            label="Current password"
            type="password"
            autoComplete="current-password"
            required
            fullWidth
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />

          <Box>
            <TextField
              id="new-password"
              label="New password"
              type="password"
              autoComplete="new-password"
              required
              fullWidth
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              slotProps={{ htmlInput: { minLength: 8, maxLength: 64 } }}
            />
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
              8-64 characters, with at least one letter and one digit.
            </Typography>
          </Box>

          {error && <Alert severity="error">{error}</Alert>}

          <Button type="submit" size="large" disabled={pending}>
            {pending ? 'Saving…' : 'Save password'}
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}
