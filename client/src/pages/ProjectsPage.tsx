import {
  Box,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useProjects } from '../api/hooks';
import type { Project } from '../api/types';

export function ProjectsPage() {
  const [includeArchived, setIncludeArchived] = useState(false);
  const { data, isLoading, error } = useProjects(includeArchived);

  return (
    <Box component="main" sx={{ maxWidth: 1152, mx: 'auto', p: 3 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between', mb: 3 }}
      >
        <Typography variant="h1">Projects</Typography>

        <FormControlLabel
          control={
            <Checkbox
              size="small"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
            />
          }
          label="Show archived"
        />
      </Stack>

      {isLoading && (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
          <CircularProgress size={28} />
        </Box>
      )}

      {error && (
        <Typography color="error" variant="body2">
          Could not load projects.
        </Typography>
      )}

      {data && data.items.length === 0 && (
        <Typography color="text.secondary" variant="body2">
          You are not a member of any project yet.
        </Typography>
      )}

      {data && data.items.length > 0 && (
        <Paper>
          <List disablePadding>
            {data.items.map((project: Project, index: number) => (
              <Box key={project.key}>
                {index > 0 && <Divider />}
                <ListItem disablePadding>
                  <ListItemButton component={RouterLink} to={`/projects/${project.key}`} sx={{ py: 1.25 }}>
                    <Typography
                      variant="overline"
                      sx={{ color: 'text.secondary', fontWeight: 700, minWidth: 88 }}
                    >
                      {project.key}
                    </Typography>
                    <ListItemText
                      primary={project.name}
                      secondary={`${project.members.length} members`}
                      slotProps={{ primary: { sx: { fontWeight: 500 } } }}
                    />
                    {project.isArchived && <Chip label="Archived" size="small" sx={{ ml: 1 }} />}
                  </ListItemButton>
                </ListItem>
              </Box>
            ))}
          </List>
        </Paper>
      )}
    </Box>
  );
}
