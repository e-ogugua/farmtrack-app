'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { storage } from '@/lib/utils/storage';
import {
  closingBirds,
  correctPoultryRecord,
  findDuplicateSubmission,
  normalizePoultryRecord,
  poshpoulePilotRecords,
  summarizePoultry,
  validatePoultryRecord,
  type PoultryKind,
  type PoultryRecord,
} from '@/lib/poultry';

const STORAGE_KEY = 'poultry-records';

const emptyForm = {
  farmName: 'PoshPOULE pilot',
  flockName: '',
  birdType: 'layer',
  date: '',
  kind: 'daily' as PoultryKind,
  openingBirds: 0,
  deaths: 0,
  birdsMoved: 0,
  eggsCollected: 0,
  feedKg: 0,
  notes: '',
};

function readCount(value: string): number {
  if (value.trim() === '') return Number.NaN;
  return Number(value);
}

export default function PoultryContent() {
  const [records, setRecords] = useState<PoultryRecord[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState<string[]>([]);
  const [farmFilter, setFarmFilter] = useState('all');
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    const stored = storage.get<Partial<PoultryRecord>[]>(STORAGE_KEY, []);
    setRecords(stored.map((row, index) => normalizePoultryRecord({
      ...row,
      id: row.id || `legacy-${index}`,
      pilotTest: true,
    }) as PoultryRecord));
  }, []);

  const farms = useMemo(
    () => Array.from(new Set(records.map((row) => row.farmName))).sort(),
    [records],
  );
  const visible = farmFilter === 'all' ? records : records.filter((row) => row.farmName === farmFilter);
  const summary = summarizePoultry(visible);
  const daily = form.kind === 'daily';

  function persist(next: PoultryRecord[]) {
    setRecords(next);
    storage.set(STORAGE_KEY, next);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const candidate = {
      ...form,
      pilotTest: true,
      deaths: form.kind === 'daily' ? form.deaths : 0,
      eggsCollected: form.kind === 'daily' ? form.eggsCollected : 0,
      feedKg: form.kind === 'daily' ? form.feedKg : 0,
      birdsMoved: form.kind === 'daily' ? 0 : form.birdsMoved,
    };
    const problems = validatePoultryRecord(candidate, records, editingId || undefined);
    if (!editingId && findDuplicateSubmission(records, { ...emptyForm, ...candidate })) {
      problems.push('This same record was already saved.');
    }
    setErrors(problems);
    if (problems.length) return;
    if (editingId) {
      const corrected = correctPoultryRecord(records, editingId, candidate);
      setErrors(corrected.errors);
      if (corrected.errors.length) return;
      persist(corrected.records);
      setEditingId(null);
    } else {
      const row: PoultryRecord = {
        ...candidate,
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      };
      persist([row, ...records]);
    }
    setForm({ ...emptyForm, farmName: form.farmName, date: form.date, kind: form.kind });
  }

  function loadPilot() {
    const existing = new Set(records.filter((row) => row.kind === 'daily').map((row) => `${row.farmName}|${row.flockName}|${row.date}`));
    const additions = poshpoulePilotRecords()
      .filter((row) => !existing.has(`${row.farmName}|${row.flockName}|${row.date}`))
      .map((row) => ({ ...row, id: crypto.randomUUID() }));
    persist([...additions, ...records]);
  }

  function downloadBackup() {
    const blob = new Blob([JSON.stringify({ demonstration: true, records }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'farmtrack-poultry-demonstration-backup.json';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-3xl font-bold">Poultry records</h1>
        <p className="text-muted-foreground">
          Demonstration only. Every row here is labeled test data. Do not enter real farm records.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card><CardHeader><CardTitle>{summary.latestBirds}</CardTitle><CardDescription>Birds after each flock&apos;s latest record</CardDescription></CardHeader></Card>
        <Card><CardHeader><CardTitle>{summary.eggsCollected}</CardTitle><CardDescription>Eggs collected</CardDescription></CardHeader></Card>
        <Card><CardHeader><CardTitle>{summary.deaths}</CardTitle><CardDescription>Deaths recorded</CardDescription></CardHeader></Card>
        <Card><CardHeader><CardTitle>{summary.feedKg.toFixed(1)} kg</CardTitle><CardDescription>Feed recorded</CardDescription></CardHeader></Card>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card><CardHeader><CardTitle>{summary.birdDays}</CardTitle><CardDescription>Bird-days from daily closing counts</CardDescription></CardHeader></Card>
        <Card><CardHeader><CardTitle>{summary.eggsPerBirdDay.toFixed(2)}</CardTitle><CardDescription>Eggs per bird-day</CardDescription></CardHeader></Card>
        <Card><CardHeader><CardTitle>{summary.feedKgPerBirdDay.toFixed(3)} kg</CardTitle><CardDescription>Feed per bird-day</CardDescription></CardHeader></Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{editingId ? 'Correct a record' : 'Add a record'}</CardTitle>
          <CardDescription>Counts must be whole numbers. One daily record is allowed for each farm, flock, and date. Egg and feed rates use bird-days.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-4 md:grid-cols-2" onSubmit={onSubmit}>
            <div><Label htmlFor="farmName">Farm</Label><Input id="farmName" value={form.farmName} onChange={(e) => setForm({ ...form, farmName: e.target.value })} /></div>
            <div><Label htmlFor="flockName">Flock</Label><Input id="flockName" value={form.flockName} onChange={(e) => setForm({ ...form, flockName: e.target.value })} /></div>
            <div><Label htmlFor="date">Date</Label><Input id="date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
            <div>
              <Label htmlFor="kind">Record type</Label>
              <select id="kind" className="flex h-10 w-full rounded-md border px-3 py-2" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as PoultryKind })}>
                <option value="daily">Daily count</option>
                <option value="addition">Addition</option>
                <option value="transfer_in">Transfer in</option>
                <option value="transfer_out">Transfer out</option>
                <option value="sale">Sale</option>
                <option value="removal">Removal</option>
              </select>
            </div>
            <div><Label htmlFor="birdType">Bird type</Label><Input id="birdType" value={form.birdType} onChange={(e) => setForm({ ...form, birdType: e.target.value })} /></div>
            <div><Label htmlFor="openingBirds">Opening birds</Label><Input id="openingBirds" type="number" min="0" step="1" value={Number.isFinite(form.openingBirds) ? form.openingBirds : ''} onChange={(e) => setForm({ ...form, openingBirds: readCount(e.target.value) })} /></div>
            {daily ? (
              <>
                <div><Label htmlFor="deaths">Deaths</Label><Input id="deaths" type="number" min="0" step="1" value={Number.isFinite(form.deaths) ? form.deaths : ''} onChange={(e) => setForm({ ...form, deaths: readCount(e.target.value) })} /></div>
                <div><Label htmlFor="eggsCollected">Eggs collected</Label><Input id="eggsCollected" type="number" min="0" step="1" value={Number.isFinite(form.eggsCollected) ? form.eggsCollected : ''} onChange={(e) => setForm({ ...form, eggsCollected: readCount(e.target.value) })} /></div>
                <div><Label htmlFor="feedKg">Feed (kg)</Label><Input id="feedKg" type="number" min="0" step="0.1" value={Number.isFinite(form.feedKg) ? form.feedKg : ''} onChange={(e) => setForm({ ...form, feedKg: e.target.value.trim() === '' ? Number.NaN : Number(e.target.value) })} /></div>
              </>
            ) : (
              <div><Label htmlFor="birdsMoved">Birds moved</Label><Input id="birdsMoved" type="number" min="1" step="1" value={Number.isFinite(form.birdsMoved) ? form.birdsMoved : ''} onChange={(e) => setForm({ ...form, birdsMoved: readCount(e.target.value), deaths: 0, eggsCollected: 0, feedKg: 0 })} /></div>
            )}
            <div className="md:col-span-2"><Label htmlFor="notes">Notes</Label><Textarea id="notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
            {errors.length > 0 && <ul className="md:col-span-2 text-sm text-red-700">{errors.map((error) => <li key={error}>{error}</li>)}</ul>}
            <div className="md:col-span-2 flex flex-wrap gap-3">
              <Button type="submit">{editingId ? 'Save correction' : 'Save demonstration record'}</Button>
              <Button type="button" variant="outline" onClick={loadPilot}>Load PoshPOULE pilot test records</Button>
              <Button type="button" variant="outline" onClick={downloadBackup}>Download demonstration backup</Button>
              {editingId && <Button type="button" variant="outline" onClick={() => { setEditingId(null); setForm(emptyForm); setErrors([]); }}>Cancel correction</Button>}
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="flex items-center gap-3">
        <Label htmlFor="farmFilter">Farm filter</Label>
        <select id="farmFilter" className="rounded-md border px-3 py-2" value={farmFilter} onChange={(e) => setFarmFilter(e.target.value)}>
          <option value="all">All farms</option>
          {farms.map((farm) => <option key={farm} value={farm}>{farm}</option>)}
        </select>
      </div>

      <div className="space-y-3">
        {visible.length === 0 && <p className="text-muted-foreground">No demonstration records yet.</p>}
        {visible.map((row) => (
          <Card key={row.id}>
            <CardContent className="flex flex-col gap-2 p-4 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="font-semibold">{row.farmName} · {row.flockName}</p>
                <p className="text-sm text-muted-foreground">{row.date} · {row.birdType} · {row.kind.replace('_', ' ')} · demonstration test data{row.correctedAt ? ' · corrected' : ''}</p>
              </div>
              <div className="flex flex-col gap-2 md:items-end">
                <p className="text-sm">Open {row.openingBirds} · deaths {row.deaths} · moved {row.birdsMoved} · close {closingBirds(row)} · eggs {row.eggsCollected} · feed {row.feedKg} kg</p>
                <Button type="button" variant="outline" onClick={() => {
                  setEditingId(row.id);
                  setForm({
                    farmName: row.farmName,
                    flockName: row.flockName,
                    birdType: row.birdType,
                    date: row.date,
                    kind: row.kind,
                    openingBirds: row.openingBirds,
                    deaths: row.deaths,
                    birdsMoved: row.birdsMoved,
                    eggsCollected: row.eggsCollected,
                    feedKg: row.feedKg,
                    notes: row.notes,
                  });
                  setErrors([]);
                }}>Correct</Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
