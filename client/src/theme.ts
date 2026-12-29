import { createTheme } from '@mui/material/styles';

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#0c66e4', dark: '#0055cc', light: '#deebff' },
    secondary: { main: '#5e4db2' },
    error: { main: '#de350b' },
    warning: { main: '#b65c02' },
    success: { main: '#1f845a' },
    background: { default: '#f7f8f9', paper: '#ffffff' },
    text: { primary: '#172b4d', secondary: '#44546f' },
    divider: '#dcdfe4',
  },
  shape: { borderRadius: 6 },
  typography: {
    fontFamily: [
      '-apple-system',
      'BlinkMacSystemFont',
      '"Segoe UI"',
      'Roboto',
      '"Helvetica Neue"',
      'Arial',
      'sans-serif',
    ].join(','),
    fontSize: 14,
    h1: { fontSize: '1.5rem', fontWeight: 600, lineHeight: 1.25 },
    h2: { fontSize: '1rem', fontWeight: 600, lineHeight: 1.3 },
    h3: { fontSize: '0.875rem', fontWeight: 600, lineHeight: 1.4 },
    subtitle2: { fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em' },
    body2: { fontSize: '0.875rem' },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true, variant: 'contained' },
      styleOverrides: {
        root: { textTransform: 'none', fontWeight: 500 },
      },
    },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: { border: '1px solid #dcdfe4' },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        head: {
          fontSize: '0.6875rem',
          fontWeight: 700,
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          color: '#44546f',
          backgroundColor: '#f7f8f9',
        },
        body: { fontSize: '0.875rem' },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: { '&:last-child td': { borderBottom: 0 } },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: { fontWeight: 600, fontSize: '0.6875rem' },
      },
    },
    MuiTextField: {
      defaultProps: { size: 'small' },
    },
    MuiSelect: {
      defaultProps: { size: 'small' },
    },
  },
});
