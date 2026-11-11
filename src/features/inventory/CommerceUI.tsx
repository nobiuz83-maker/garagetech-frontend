import { useState } from 'react';
import type { ReactNode } from 'react';
import { Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, MenuItem, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, TableSortLabel, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
export function CommerceNotice({ error, message, onClose }: { error: string; message: string; onClose: () => void }) {
  const { t } = useTranslation();
  return (error || message) ? <Alert severity={error || message !== 'commerce:saved' ? 'error' : 'success'} closeText={t('common:close')} onClose={onClose}>{t(error || message, { defaultValue: t('commerce:invalid') })}</Alert> : null;
}

export interface Column<T> { key: string; label: string; value: (row: T) => string | number; render?: (row: T) => ReactNode }

export function CommerceTable<T extends { id: string }>({ rows, columns, actions }: { rows: T[]; columns: Column<T>[]; actions?: (row: T) => ReactNode }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [sort, setSort] = useState('');
  const [ascending, setAscending] = useState(true);
  const column = columns.find(c => c.key === sort);
  const sorted = [...rows].sort((a, b) => {
    if (!column) return 0;
    const x = column.value(a), y = column.value(b);
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * (ascending ? 1 : -1);
  });
  const currentPage = Math.min(page, Math.max(0, Math.ceil(rows.length / size) - 1));
  const shown = sorted.slice(currentPage * size, (currentPage + 1) * size);
  return <><Stack direction="row" spacing={1} sx={{ display: { xs: 'flex', md: 'none' } }}>
    <TextField select fullWidth label={t('commerce:sortBy')} value={sort} onChange={e => setSort(e.target.value)}>
      <MenuItem value="">{t('commerce:none')}</MenuItem>{columns.map(c => <MenuItem key={c.key} value={c.key}>{t(c.label)}</MenuItem>)}
    </TextField>
    <Button onClick={() => setAscending(!ascending)}>{t(`commerce:${ascending ? 'ascending' : 'descending'}`)}</Button>
  </Stack><TableContainer sx={{ display: { xs: 'none', md: 'block' } }}>
      <Table size="small">
        <TableHead>
          <TableRow>{columns.map(c => <TableCell key={c.key}>
            <TableSortLabel active={sort === c.key} direction={ascending ? 'asc' : 'desc'} onClick={() => {
              setAscending(sort === c.key ? !ascending : true);
              setSort(c.key);
            }}>{t(c.label)}</TableSortLabel>
          </TableCell>)}{actions && <TableCell>{t('common:actions')}</TableCell>}</TableRow>
        </TableHead>
        <TableBody>{shown.map(row => <TableRow key={row.id}>{columns.map(c => <TableCell key={c.key}>{c.render ? c.render(row) : c.value(row)}</TableCell>)}{actions && <TableCell>{actions(row)}</TableCell>}</TableRow>)}</TableBody>
      </Table>
    </TableContainer>
    <Stack spacing={2} sx={{ display: { xs: 'flex', md: 'none' } }}>{shown.map(row => <Card key={row.id} variant="outlined">
      <CardContent>{columns.map(c => <Typography key={c.key}>
        <strong>{t(c.label)}: </strong>{c.render ? c.render(row) : c.value(row)}
      </Typography>)}{actions && <Box sx={{ mt: 1 }}>{actions(row)}</Box>}</CardContent>
    </Card>)}</Stack>
    {!rows.length && <Alert severity="info">{t('commerce:empty')}</Alert>}
    <TablePagination component="div" count={rows.length} rowsPerPage={size} page={currentPage} onPageChange={(_, p) => setPage(p)} onRowsPerPageChange={e => {
      setSize(Number(e.target.value));
      setPage(0);
    }} labelRowsPerPage={t('commerce:rowsPerPage')} labelDisplayedRows={({ from, to, count }) => t('commerce:pagination', { from, to, count })} getItemAriaLabel={type => t(`commerce:${type}`)} />
  </>;
}

export function ConfirmAction({ open, onClose, onConfirm, children, error }: { open: boolean; onClose: () => void; onConfirm: () => void; children?: ReactNode; error?: string }) {
  const { t } = useTranslation();
  return <Dialog open={open} onClose={onClose}>
    <DialogTitle>{t('commerce:confirmTitle')}</DialogTitle>
    <DialogContent>{children ?? t('commerce:confirmText')}{error && error !== 'commerce:saved' && <Alert severity="error">{t(error, { defaultValue: t('commerce:invalid') })}</Alert>}</DialogContent>
    <DialogActions>
      <Button onClick={onClose}>{t('common:cancel')}</Button>
      <Button onClick={onConfirm}>{t('commerce:confirm')}</Button>
    </DialogActions>
  </Dialog>;
}
