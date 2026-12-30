import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'react-toastify';
import { DataTable, Details, type Column } from '../../components/data-table';
import { Skeleton } from '../../components/loader';
import { Badge, ErrorNote, Field, Modal } from '../../components/ui';
import { api, queryClient } from '../../lib/api';
import { fromPaise } from '../../lib/ledger';
import { paymentItems, ProofButton, total, type Payment } from '../subscriber/payments';

const TABLE: Column<Payment>[] = [
  { key: 'payer', label: 'Payer', filter: true, value: (p) => p.payer ?? '' },
  { key: 'week', label: 'Week', filter: true, wide: true, value: (p) => p.weekNumber },
  { key: 'amount', label: 'Amount', num: true, value: total, render: (p) => fromPaise(total(p)) },
  { key: 'method', label: 'Method', filter: true, wide: true, value: (p) => p.method },
  { key: 'status', label: 'Status', filter: true, value: (p) => p.status, render: (p) => <Badge status={p.status} /> },
];

export default function VerifyPayments() {
  const list = useQuery({ queryKey: ['payments'], queryFn: () => api<Payment[]>('/payments'), refetchInterval: 60_000 });
  const [viewing, setViewing] = useState<Payment>();
  const [reason, setReason] = useState('');
  const review = useMutation({
    mutationFn: (decision: 'ACKNOWLEDGE' | 'REJECT') => api(`/payments/${viewing!.id}/review`, 'POST', { decision, ...(reason && { adminNote: reason }) }),
    onSuccess: (_, decision) => {
      toast.success(decision === 'ACKNOWLEDGE' ? 'Added to the ledger' : 'Payment rejected');
      setViewing(undefined);
      queryClient.invalidateQueries();
    },
  });

  return (
    <>
      <h1>Verify payments</h1>
      <p className="muted">Check the money has arrived before acknowledging. Only then is it added to the ledger.</p>
      <ErrorNote error={list.error} />
      {list.isPending && <Skeleton />}
      {list.data?.length === 0 && <p className="empty">No payments reported yet.</p>}
      {!!list.data?.length && <DataTable rows={list.data} columns={TABLE} onRow={(p) => { review.reset(); setReason(''); setViewing(p); }} />}
      {viewing && (
        <Modal drawer title={viewing.payer ?? 'Payment'} onClose={() => setViewing(undefined)}>
          <Details items={paymentItems(viewing)} />
          <ProofButton p={viewing} />
          {viewing.status === 'SUBMITTED' && (
            <>
              <Field label="Note to subscriber (required to reject)"><input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></Field>
              <ErrorNote error={review.error} />
              <button className="btn" disabled={review.isPending} onClick={() => review.mutate('ACKNOWLEDGE')}>Acknowledge {fromPaise(total(viewing))}</button>
              <button className="btn quiet" disabled={review.isPending || !reason.trim()} onClick={() => review.mutate('REJECT')}>Reject</button>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
