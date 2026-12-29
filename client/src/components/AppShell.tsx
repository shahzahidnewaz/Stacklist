import {
  AppBar,
  Avatar,
  Box,
  Breadcrumbs,
  Button,
  Divider,
  Drawer,
  Link as MuiLink,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  Toolbar,
  Typography,
} from '@mui/material';
import type { ReactNode } from 'react';
import { Link as RouterLink, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

const DRAWER_WIDTH = 240;

function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0 || parts[0] === '') return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function useBreadcrumbs(): { label: string; to?: string }[] {
  const location = useLocation();
  const segments = location.pathname.split('/').filter(Boolean);

  if (segments.length === 0 || segments[0] !== 'projects') {
    if (segments[0] === 'dashboard') return [{ label: 'Dashboard' }];
    if (segments[0] === 'issues') {
      return [{ label: 'Projects', to: '/projects' }, { label: segments[1] ?? '' }];
    }
    if (segments[0] === 'sprints') {
      return [{ label: 'Projects', to: '/projects' }, { label: 'Sprint report' }];
    }
    return [];
  }

  const crumbs: { label: string; to?: string }[] = [
    { label: 'Projects', to: segments.length > 1 ? '/projects' : undefined },
  ];
  if (segments[1]) {
    crumbs.push({
      label: segments[1],
      to: segments.length > 2 ? `/projects/${segments[1]}` : undefined,
    });
  }
  if (segments[2]) {
    const labels: Record<string, string> = { board: 'Board', sprints: 'Sprints', members: 'Members' };
    crumbs.push({ label: labels[segments[2]] ?? segments[2] });
  }
  return crumbs;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const crumbs = useBreadcrumbs();

  async function signOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  const navItems = [
    { to: '/projects', label: 'Projects', end: true },
    { to: '/dashboard', label: 'Dashboard', end: false },
  ];

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <Drawer
        variant="permanent"
        sx={{
          display: { xs: 'none', md: 'block' },
          width: DRAWER_WIDTH,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            boxSizing: 'border-box',
            width: DRAWER_WIDTH,
            bgcolor: '#101214',
            color: '#c7d1db',
            borderRight: 'none',
          },
        }}
      >
        <Box sx={{ px: 2, py: 2.5 }}>
          <Typography
            component={RouterLink}
            to="/projects"
            sx={{ color: '#fff', fontWeight: 700, fontSize: '1.05rem', textDecoration: 'none' }}
          >
            Stacklist
          </Typography>
        </Box>

        <Divider sx={{ borderColor: 'rgba(255,255,255,0.12)' }} />

        <List sx={{ px: 1, py: 1 }}>
          {navItems.map((item) => (
            <ListItemButton
              key={item.to}
              component={NavLink}
              to={item.to}
              end={item.end}
              sx={{
                borderRadius: 1,
                color: '#c7d1db',
                mb: 0.25,
                '&.active': { bgcolor: 'rgba(255,255,255,0.14)', color: '#fff' },
                '&:hover': { bgcolor: 'rgba(255,255,255,0.08)' },
              }}
            >
              <ListItemText
                primary={item.label}
                slotProps={{ primary: { sx: { fontSize: '0.875rem', fontWeight: 500 } } }}
              />
            </ListItemButton>
          ))}
        </List>
      </Drawer>

      <Box sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minWidth: 0 }}>
        <AppBar
          position="sticky"
          color="inherit"
          elevation={0}
          sx={{ borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}
        >
          <Toolbar sx={{ gap: 2, justifyContent: 'space-between' }}>
            <Breadcrumbs separator="/" aria-label="breadcrumb">
              {crumbs.map((crumb, index) =>
                crumb.to ? (
                  <MuiLink
                    key={`${crumb.label}-${index}`}
                    component={RouterLink}
                    to={crumb.to}
                    underline="hover"
                    color="text.secondary"
                    variant="body2"
                  >
                    {crumb.label}
                  </MuiLink>
                ) : (
                  <Typography key={`${crumb.label}-${index}`} color="text.primary" variant="body2">
                    {crumb.label}
                  </Typography>
                ),
              )}
            </Breadcrumbs>

            {user && (
              <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                <Avatar sx={{ bgcolor: 'primary.main', fontSize: '0.6875rem', fontWeight: 700, height: 28, width: 28 }}>
                  {initials(user.fullName)}
                </Avatar>
                <Typography variant="body2" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' } }}>
                  {user.fullName}
                </Typography>
                <Button variant="outlined" size="small" onClick={() => void signOut()}>
                  Sign out
                </Button>
              </Stack>
            )}
          </Toolbar>
        </AppBar>

        <Box sx={{ flexGrow: 1 }}>{children}</Box>
      </Box>
    </Box>
  );
}
