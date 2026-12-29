import {
  Alert,
  Box,
  CircularProgress,
  FormControl,
  Grid,
  InputLabel,
  LinearProgress,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useDashboard } from '../api/hooks';
import { STATUS_LABELS, TYPE_LABELS, type IssueStatus } from '../api/types';

function Tally({ title, data }: { title: string; data: Record<string, number> }) {
  const entries = Object.entries(data);

  return (
    <Paper component="section" className="widget" sx={{ p: 2.5, height: '100%' }}>
      <Typography variant="h2" sx={{ mb: 1.5 }}>{title}</Typography>
      {entries.length === 0 && (
        <Typography variant="body2" color="text.secondary">No data</Typography>
      )}
      <Stack component="ul" divider={<Box sx={{ borderBottom: '1px solid', borderColor: 'divider' }} />} sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {entries.map(([key, count]) => (
          <Stack
            component="li"
            key={key}
            direction="row"
            sx={{ alignItems: 'center', justifyContent: 'space-between', py: 0.75 }}
          >
            <Typography variant="body2">
              {STATUS_LABELS[key as IssueStatus] ?? TYPE_LABELS[key as keyof typeof TYPE_LABELS] ?? key}
            </Typography>
            <Typography variant="body2" color="text.secondary">{count}</Typography>
          </Stack>
        ))}
      </Stack>
    </Paper>
  );
}

export function DashboardPage() {
  const [project, setProject] = useState('');
  const [type, setType] = useState('');
  const [member, setMember] = useState('');

  const filters: Record<string, string | undefined> = {};
  if (project) filters.project = project;
  if (type) filters.type = type;
  if (member) filters.member = member;

  const { data, isLoading, error } = useDashboard(filters);

  if (isLoading) {
    return (
      <Box component="main" sx={{ p: 3 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  if (error || !data) {
    return (
      <Box component="main" sx={{ p: 3 }}>
        <Alert severity="warning">
          The dashboard is available to project managers and administrators.
        </Alert>
      </Box>
    );
  }

  const maxHistory = Math.max(...data.sprintHistory.map((s) => s.committedPoints), 1);

  const stats = [
    { label: 'Issues', value: data.totals.issues },
    { label: 'Open', value: data.totals.openIssues },
    { label: 'Completed points', value: data.completedPoints },
    { label: 'Remaining points', value: data.remainingPoints },
  ];

  return (
    <Box component="main" sx={{ p: 3 }}>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between', mb: 3 }}
      >
        <Typography variant="h1">Dashboard</Typography>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
          <FormControl size="small" sx={{ minWidth: 150 }}>
            <InputLabel shrink htmlFor="dash-project">Project</InputLabel>
            <Select
              native
              id="dash-project"
              label="Project"
              value={project}
              onChange={(e) => setProject(e.target.value)}
            >
              <option value="">All projects</option>
              {data.activeProjects.map((p) => (
                <option key={p.key} value={p.key}>{p.key}</option>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: 150 }}>
            <InputLabel shrink htmlFor="dash-type">Type</InputLabel>
            <Select
              native
              id="dash-type"
              label="Type"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="">All types</option>
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: 150 }}>
            <InputLabel shrink htmlFor="dash-member">Member</InputLabel>
            <Select
              native
              id="dash-member"
              label="Member"
              value={member}
              onChange={(e) => setMember(e.target.value)}
            >
              <option value="">Everyone</option>
              <option value="me">Assigned to me</option>
            </Select>
          </FormControl>
        </Stack>
      </Stack>

      <Grid container spacing={2} sx={{ mb: 3 }}>
        {stats.map((stat) => (
          <Grid key={stat.label} size={{ xs: 12, sm: 6, md: 3 }}>
            <Paper sx={{ p: 2.5 }}>
              <Typography variant="h1" sx={{ mb: 0.25 }}>{stat.value}</Typography>
              <Typography variant="subtitle2" color="text.secondary" sx={{ textTransform: 'uppercase' }}>
                {stat.label}
              </Typography>
            </Paper>
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}><Tally title="Issues by project" data={Object.fromEntries(data.issuesByProject.map((p) => [p.key, p.count]))} /></Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}><Tally title="Issues by type" data={data.issuesByType} /></Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}><Tally title="Issues by priority" data={data.issuesByPriority} /></Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}><Tally title="Issues by status" data={data.issuesByStatus} /></Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}><Tally title="Bugs by severity" data={data.bugsBySeverity} /></Grid>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}><Tally title="Bugs by status" data={data.bugsByStatus} /></Grid>
      </Grid>

      <Paper component="section" className="widget" sx={{ mb: 2, p: 2.5 }}>
        <Typography variant="h2" sx={{ mb: 2 }}>Active sprint progress</Typography>
        {data.activeSprintProgress.length === 0 && (
          <Typography variant="body2" color="text.secondary">No active sprints</Typography>
        )}
        <Stack spacing={1.5}>
          {data.activeSprintProgress.map((sprint) => {
            const percent = sprint.totalPoints > 0 ? Math.round((sprint.completedPoints / sprint.totalPoints) * 100) : 0;
            return (
              <Box key={sprint.sprintId}>
                <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}>
                  <Typography variant="body2">{sprint.name}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {sprint.completedPoints}/{sprint.totalPoints}
                  </Typography>
                </Stack>
                <LinearProgress
                  variant="determinate"
                  value={percent}
                  aria-label={`${sprint.name} progress`}
                  sx={{ borderRadius: 1, height: 8 }}
                />
              </Box>
            );
          })}
        </Stack>
      </Paper>

      <Paper component="section" className="widget" sx={{ mb: 2, p: 2.5 }}>
        <Typography variant="h2" sx={{ mb: 2 }}>Sprint completion history</Typography>
        {data.sprintHistory.length === 0 && (
          <Typography variant="body2" color="text.secondary">No closed sprints</Typography>
        )}
        <Stack spacing={1.5}>
          {data.sprintHistory.map((sprint) => (
            <Box key={sprint.sprintId}>
              <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}>
                <Typography variant="body2">{sprint.name}</Typography>
                <Typography variant="body2" color="text.secondary">{sprint.completionPercent}%</Typography>
              </Stack>
              <LinearProgress
                variant="determinate"
                value={Math.round((sprint.committedPoints / maxHistory) * 100)}
                aria-label={`${sprint.name} committed points`}
                sx={{ borderRadius: 1, height: 8 }}
              />
            </Box>
          ))}
        </Stack>
      </Paper>

      <Paper component="section" className="widget" sx={{ p: 2.5 }}>
        <Typography variant="h2" sx={{ mb: 2 }}>Workload per member</Typography>
        <TableContainer>
          <Table className="backlog">
            <TableHead>
              <TableRow>
                <TableCell>Member</TableCell>
                <TableCell>Open issues</TableCell>
                <TableCell>Open points</TableCell>
                <TableCell>By status</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.workload.members.map((row) => (
                <TableRow key={row.user.id} hover>
                  <TableCell>{row.user.fullName}</TableCell>
                  <TableCell>{row.openIssues}</TableCell>
                  <TableCell>{row.openPoints}</TableCell>
                  <TableCell>
                    {Object.entries(row.byStatus)
                      .map(([status, count]) => `${STATUS_LABELS[status as IssueStatus] ?? status}: ${count}`)
                      .join(', ') || '—'}
                  </TableCell>
                </TableRow>
              ))}
              {data.workload.unassigned.openIssues > 0 && (
                <TableRow hover>
                  <TableCell>Unassigned</TableCell>
                  <TableCell>{data.workload.unassigned.openIssues}</TableCell>
                  <TableCell>{data.workload.unassigned.openPoints}</TableCell>
                  <TableCell>—</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    </Box>
  );
}
