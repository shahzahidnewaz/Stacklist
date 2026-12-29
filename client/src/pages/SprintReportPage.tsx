import { Alert, Box, Button, CircularProgress, Grid, Paper, Stack, Typography } from '@mui/material';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useBurndown, useSprintReport } from '../api/hooks';

export function SprintReportPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const report = useSprintReport(id);
  const burndown = useBurndown(id);

  if (report.isLoading) {
    return (
      <Box component="main" sx={{ p: 3 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  if (report.error || !report.data) {
    return (
      <Box component="main" sx={{ p: 3 }}>
        <Alert severity="error" sx={{ mb: 2 }}>No sprint with that id.</Alert>
        <Button component={RouterLink} to="/projects" variant="outlined">Back to projects</Button>
      </Box>
    );
  }

  const data = report.data;
  const chart = burndown.data;

  const series =
    chart?.series.map((point, index) => ({
      day: `Day ${point.day}`,
      date: point.date,
      remaining: point.remainingPoints,
      ideal: Math.round((chart.ideal[index]?.remainingPoints ?? 0) * 100) / 100,
    })) ?? [];

  const stats = [
    { label: 'Committed', value: data.committedPoints },
    { label: 'Completed', value: data.completedPoints },
    { label: 'Completion', value: `${data.completionPercent}%` },
    { label: 'Issues done', value: data.issuesCompleted },
    { label: 'Not done', value: data.issuesNotCompleted },
    { label: 'Added after start', value: data.issuesAddedAfterStart },
  ];

  return (
    <Box component="main" sx={{ p: 3 }}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start', justifyContent: 'space-between', mb: 3 }}>
        <Box>
          <Typography variant="h1">{data.sprint.name}</Typography>
          {data.sprint.goal && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {data.sprint.goal}
            </Typography>
          )}
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
            {data.sprint.startDate} to {data.sprint.endDate}
          </Typography>
        </Box>
        <Button variant="outlined" onClick={() => navigate(-1)}>Back</Button>
      </Stack>

      <Grid container spacing={2} sx={{ mb: 3 }}>
        {stats.map((stat) => (
          <Grid key={stat.label} size={{ xs: 6, sm: 4, md: 2 }}>
            <Paper sx={{ p: 2 }}>
              <Typography variant="h1" sx={{ mb: 0.25 }}>{stat.value}</Typography>
              <Typography variant="subtitle2" color="text.secondary" sx={{ textTransform: 'uppercase' }}>
                {stat.label}
              </Typography>
            </Paper>
          </Grid>
        ))}
      </Grid>

      <Paper sx={{ p: 2.5 }}>
        <Typography variant="h2" sx={{ mb: 2 }}>Burndown</Typography>

        {!chart && <Typography color="text.secondary">Loading chart…</Typography>}

        {chart && (
          <Box role="img" aria-label={`Burndown for ${chart.sprint.name}`} sx={{ height: 260, width: '100%' }}>
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={series} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#dcdfe4" />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#626f86' }} />
                <YAxis tick={{ fontSize: 12, fill: '#626f86' }} allowDecimals={false} />
                <Tooltip
                  formatter={(value: number, name: string) => [`${value} points`, name]}
                  labelFormatter={(label: string, payload) =>
                    payload?.[0]?.payload?.date ? `${label} (${payload[0].payload.date})` : label
                  }
                />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="ideal"
                  name="Ideal"
                  stroke="#626f86"
                  strokeDasharray="4 4"
                  dot={false}
                  strokeWidth={1.5}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="remaining"
                  name="Remaining"
                  stroke="#0c66e4"
                  strokeWidth={2.5}
                  dot={{ r: 2.5 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </Box>
        )}

        {chart && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            {chart.totalDays} days · {chart.sprint.committedPoints} points planned at start.
          </Typography>
        )}
      </Paper>
    </Box>
  );
}
