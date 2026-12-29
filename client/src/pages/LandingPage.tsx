import BugReportIcon from '@mui/icons-material/BugReport';
import DashboardIcon from '@mui/icons-material/Dashboard';
import GroupsIcon from '@mui/icons-material/Groups';
import TimelineIcon from '@mui/icons-material/Timeline';
import ViewKanbanIcon from '@mui/icons-material/ViewKanban';
import {
  AppBar,
  Box,
  Button,
  Container,
  Grid,
  Paper,
  Stack,
  Toolbar,
  Typography,
} from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

const FEATURES = [
  {
    icon: <ViewKanbanIcon fontSize="inherit" />,
    title: 'Scrum board',
    body: 'Four columns, drag and drop between them, and a keyboard path for every transition. Optimistic locking stops two people moving the same card silently.',
  },
  {
    icon: <TimelineIcon fontSize="inherit" />,
    title: 'Sprint reporting',
    body: 'A burndown rebuilt from the activity history, not from current status, so past days stay accurate. Committed, completed and scope added after start.',
  },
  {
    icon: <BugReportIcon fontSize="inherit" />,
    title: 'Bugs with detail',
    body: 'Environment, steps to reproduce, expected and actual results, severity. Linked to the story it blocks so you can see what a fix unblocks.',
  },
  {
    icon: <GroupsIcon fontSize="inherit" />,
    title: 'Roles that mean something',
    body: 'Only a QA member can send an issue back from In Review or verify it as Done. Reopening a finished issue needs a manager.',
  },
  {
    icon: <DashboardIcon fontSize="inherit" />,
    title: 'Dashboards',
    body: 'Issues by project, type, priority and status, bug severity, active sprint progress and workload per member. Filterable.',
  },
];

const STEPS = [
  { number: '1', title: 'Create an account', body: 'Sign up with your email and a password. No invite needed.' },
  { number: '2', title: 'Ask to join a project', body: 'A project manager adds you to their project from the Members page.' },
  { number: '3', title: 'Plan a sprint', body: 'Rank the backlog, pull issues into a sprint, then start it.' },
  { number: '4', title: 'Ship and report', body: 'Move work across the board and read the burndown when the sprint closes.' },
];

export function LandingPage() {
  const { user } = useAuth();

  return (
    <Box sx={{ bgcolor: 'background.default', minHeight: '100vh' }}>
      <AppBar
        position="static"
        color="inherit"
        elevation={0}
        sx={{ bgcolor: 'background.paper', borderBottom: '1px solid', borderColor: 'divider' }}
      >
        <Toolbar sx={{ justifyContent: 'space-between' }}>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            Stacklist
          </Typography>

          <Stack direction="row" spacing={1}>
            {user ? (
              <Button component={RouterLink} to="/projects">
                Open the app
              </Button>
            ) : (
              <>
                <Button component={RouterLink} to="/login" variant="outlined">
                  Sign in
                </Button>
                <Button component={RouterLink} to="/register">
                  Get started
                </Button>
              </>
            )}
          </Stack>
        </Toolbar>
      </AppBar>

      <Box
        sx={{
          background: 'linear-gradient(180deg, #deebff 0%, #f7f8f9 100%)',
          borderBottom: '1px solid',
          borderColor: 'divider',
          py: { xs: 8, md: 12 },
        }}
      >
        <Container maxWidth="md">
          <Stack spacing={3} sx={{ alignItems: 'center', textAlign: 'center' }}>
            <Typography
              variant="h1"
              sx={{ fontSize: { xs: '2rem', md: '3rem' }, fontWeight: 700, lineHeight: 1.15 }}
            >
              Plan sprints, track issues, ship on time
            </Typography>
            <Typography variant="h3" color="text.secondary" sx={{ fontWeight: 400, maxWidth: 620 }}>
              A focused agile tracker for small teams. Backlog ranking, a drag-and-drop board,
              bug tracking and sprint reports, without the enterprise overhead.
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ pt: 1 }}>
              {user ? (
                <Button component={RouterLink} to="/projects" size="large">
                  Open the app
                </Button>
              ) : (
                <>
                  <Button component={RouterLink} to="/register" size="large" sx={{ px: 4 }}>
                    Create a free account
                  </Button>
                  <Button component={RouterLink} to="/login" size="large" variant="outlined" sx={{ px: 4 }}>
                    Sign in
                  </Button>
                </>
              )}
            </Stack>
          </Stack>
        </Container>
      </Box>

      <Container maxWidth="lg" sx={{ py: { xs: 6, md: 10 } }}>
        <Typography variant="h1" sx={{ mb: 1, textAlign: 'center' }}>
          What you get
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 5, textAlign: 'center' }}>
          Everything a sprint needs, nothing that gets in the way.
        </Typography>

        <Grid container spacing={3}>
          {FEATURES.map((feature) => (
            <Grid key={feature.title} size={{ xs: 12, sm: 6, md: 4 }}>
              <Paper sx={{ height: '100%', p: 3 }}>
                <Box sx={{ color: 'primary.main', fontSize: 32, mb: 1 }}>{feature.icon}</Box>
                <Typography variant="h2" sx={{ mb: 1 }}>{feature.title}</Typography>
                <Typography variant="body2" color="text.secondary">{feature.body}</Typography>
              </Paper>
            </Grid>
          ))}
        </Grid>
      </Container>

      <Box sx={{ bgcolor: 'background.paper', borderTop: '1px solid', borderColor: 'divider', py: { xs: 6, md: 10 } }}>
        <Container maxWidth="lg">
          <Typography variant="h1" sx={{ mb: 1, textAlign: 'center' }}>
            How it works
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 5, textAlign: 'center' }}>
            From sign-up to your first sprint report.
          </Typography>

          <Grid container spacing={3}>
            {STEPS.map((step) => (
              <Grid key={step.number} size={{ xs: 12, sm: 6, md: 3 }}>
                <Stack spacing={1.5} sx={{ alignItems: 'flex-start' }}>
                  <Box
                    sx={{
                      alignItems: 'center',
                      bgcolor: 'primary.main',
                      borderRadius: '50%',
                      color: '#fff',
                      display: 'flex',
                      fontWeight: 700,
                      height: 36,
                      justifyContent: 'center',
                      width: 36,
                    }}
                  >
                    {step.number}
                  </Box>
                  <Typography variant="h2">{step.title}</Typography>
                  <Typography variant="body2" color="text.secondary">{step.body}</Typography>
                </Stack>
              </Grid>
            ))}
          </Grid>
        </Container>
      </Box>

      <Container maxWidth="md" sx={{ py: { xs: 6, md: 10 } }}>
        <Stack spacing={2.5} sx={{ alignItems: 'center', textAlign: 'center' }}>
          <Typography variant="h1">Ready to try it?</Typography>
          <Typography color="text.secondary">
            Create an account in seconds. You will be added as a team member and can ask a
            project manager to add you to their project.
          </Typography>
          {user ? (
            <Button component={RouterLink} to="/projects" size="large">
              Open the app
            </Button>
          ) : (
            <Button component={RouterLink} to="/register" size="large" sx={{ px: 4 }}>
              Create a free account
            </Button>
          )}
        </Stack>
      </Container>

      <Box
        component="footer"
        sx={{ bgcolor: '#101214', color: '#9fadbc', py: 4 }}
      >
        <Container maxWidth="lg">
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={2}
            sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
          >
            <Typography variant="body2" sx={{ color: '#fff', fontWeight: 700 }}>
              Stacklist
            </Typography>
            <Typography variant="caption">
              Agile project and issue management
            </Typography>
          </Stack>
        </Container>
      </Box>
    </Box>
  );
}
