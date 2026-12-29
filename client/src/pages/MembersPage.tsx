import {
  Alert,
  Box,
  Button,
  CircularProgress,
  FormControl,
  MenuItem,
  Paper,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useProject, useUpdateMemberFunction } from '../api/hooks';
import type { MemberFunction, ProjectMember } from '../api/types';

export function MembersPage() {
  const { key } = useParams<{ key: string }>();
  const project = useProject(key);
  const updateFunction = useUpdateMemberFunction(key ?? '');
  const [error, setError] = useState<string | null>(null);

  if (project.isLoading) {
    return (
      <Box component="main" sx={{ p: 3 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  if (project.error || !project.data) {
    return (
      <Box component="main" sx={{ p: 3 }}>
        <Alert severity="error" sx={{ mb: 2 }}>No project with the key {key}.</Alert>
        <Button component={RouterLink} to="/projects" variant="outlined">Back to projects</Button>
      </Box>
    );
  }

  async function change(member: ProjectMember, value: MemberFunction) {
    setError(null);
    try {
      await updateFunction.mutateAsync({ userId: member.id, memberFunction: value });
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not change the member function.',
      );
    }
  }

  return (
    <Box component="main" sx={{ maxWidth: 1152, mx: 'auto', p: 3 }}>
      <Box sx={{ mb: 3 }}>
        <Typography variant="h1">Members</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          A QA member may send an issue back from In Review or verify it as Done.
          Everyone else is a Developer.
        </Typography>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper}>
        <Table className="backlog">
          <TableHead>
            <TableRow>
              <TableCell>Name</TableCell>
              <TableCell>Email</TableCell>
              <TableCell>System role</TableCell>
              <TableCell>Function</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {project.data.members.map((member) => (
              <TableRow key={member.id} hover>
                <TableCell>{member.fullName}</TableCell>
                <TableCell>{member.email}</TableCell>
                <TableCell>{member.role}</TableCell>
                <TableCell>
                  <FormControl size="small" sx={{ minWidth: 150 }}>
                    <Select
                      id={`fn-${member.id}`}
                      inputProps={{ 'aria-label': `Function for ${member.fullName}` }}
                      value={member.function}
                      onChange={(e) => void change(member, e.target.value as MemberFunction)}
                      disabled={member.id === project.data?.manager.id || updateFunction.isPending}
                    >
                      <MenuItem value="DEVELOPER">Developer</MenuItem>
                      <MenuItem value="QA">QA</MenuItem>
                    </Select>
                  </FormControl>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}
