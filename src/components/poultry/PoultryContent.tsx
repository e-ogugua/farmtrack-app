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
  poshpoulePilotRecords,
  summarizePoultry,
  validatePoultryRecord,
  type PoultryRecord,
} from '@/lib/poultry';

const STORAGE_KEY = 'poultry-records';

const emptyForm = {
  farmName: 'PoshPOULE pilot',
  flockName: '',
  birdType: 'layer',
  date: '',
  openingBirds: 0,
  deaths: 0,
  eggsCollected: 0,
  feedKg: 0,
  notes: '',
};

export default function PoultryContent() {
  const [records, setRecords] = useState<PoultryRecord[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState<string[]>([]);
  const [farmFilter, setFarmFilter] = useState('all');

  useEffect(() => {
    setRecords(storage.get<PoultryRecord[]>(STORAGE_KEY, []));
  }, []);

  const farms = useMemo(
    () => Array.from(new Set(records.map((row) => row.farmName))).sort(),
    [records],
  );
  const visible = farmFilter === 'all' ? records : records.filter((row) => row.farmName === farmFilter);
  const summary = summarizePoultry(visible);

  function persist(next: PoultryRecord[]) {
    setRecords(next);
    storage.set(STORAGE_KEY, next);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const problems = validatePoultryRecord(form);
    setErrors(problems);
    if (problems.length) return;
    const row: PoultryRecord = {
      ...form,
      id: crypto.randomUUID(),
      pilotTest: false,
      createdAt: new Date().toISOString(),
    };
    persist([row, ...records]);
    setForm({ ...emptyForm, farmName: form.farmName, date: form.date });
  }

  function loadPilot() {
    const existing = new Set(records.map((row) => `${row.farmName}|${row.flockName}|${row.date}`));
    const additions = poshpoulePilotRecords()
      .filter((row) => !existing.has(`${row.farmName}|${row.flockName}|${row.date}`))
      .map((row) => ({ ...row, id: crypto.randomUUID() }));
    persist([...additions, ...records]);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-3xl font-bold">Poultry records</h1>
        <p className="text-muted-foreground">
          Record flock counts, deaths, eggs, and feed for controlled testing. Pilot rows are labeled as test data.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card><CardHeader><CardTitle>{summary.latestBirds}</CardTitle><CardDescription>Birds after each flock&apos;s latest record</CardDescription></CardHeader></Card>
        <Card><CardHeader><CardTitle>{summary.eggsCollected}</CardTitle><CardDescription>Eggs collected</CardDescription></CardHeader></Card>
        <Card><CardHeader><CardTitle>{summary.deaths}</CardTitle><CardDescription>Deaths recorded</CardDescription></CardHeader></Card>
        <Card><CardHeader><CardTitle>{summary.feedKg.toFixed(1)} kg</CardTitle><CardDescription>Feed recorded</CardDescription></CardHeader></Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Add a daily record</CardTitle>
          <CardDescription>Deaths cannot be higher than the opening bird count.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-4 md:grid-cols-2" onSubmit={onSubmit}>
            <div><Label htmlFor="farmName">Farm</Label><Input id="farmName" value={form.farmName} onChange={(e) => setForm({ ...form, farmName: e.target.value })} /></div>
            <div><Label htmlFor="flockName">Flock</Label><Input id="flockName" value={form.flockName} onChange={(e) => setForm({ ...form, flockName: e.target.value })} /></div>
            <div><Label htmlFor="date">Date</Label><Input id="date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
            <div><Label htmlFor="birdType">Bird type</Label><Input id="birdType" value={form.birdType} onChange={(e) => setForm({ ...form, birdType: e.target.value })} /></div>
            <div><Label htmlFor="openingBirds">Opening birds</Label><Input id="openingBirds" type="number" min="0" value={form.openingBirds} onChange={(e) => setForm({ ...form, openingBirds: Number(e.target.value) })} /></div>
            <div><Label htmlFor="deaths">Deaths</Label><Input id="deaths" type="number" min="0" value={form.deaths} onChange={(e) => setForm({ ...form, deaths: Number(e.target.value) })} /></div>
            <div><Label htmlFor="eggsCollected">Eggs collected</Label><Input id="eggsCollected" type="number" min="0" value={form.eggsCollected} onChange={(e) => setForm({ ...form, eggsCollected: Number(e.target.value) })} /></div>
            <div><Label htmlFor="feedKg">Feed (kg)</Label><Input id="feedKg" type="number" min="0" step="0.1" value={form.feedKg} onChange={(e) => setForm({ ...form, feedKg: Number(e.target.value) })} /></div>
            <div className="md:col-span-2"><Label htmlFor="notes">Notes</Label><Textarea id="notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
            {errors.length > 0 && <ul className="md:col-span-2 text-sm text-red-700">{errors.map((error) => <li key={error}>{error}</li>)}</ul>}
            <div className="md:col-span-2 flex flex-wrap gap-3">
              <Button type="submit">Save record</Button>
              <Button type="button" variant="outline" onClick={loadPilot}>Load PoshPOULE pilot test records</Button>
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
        {visible.length === 0 && <p className="text-muted-foreground">No poultry records yet.</p>}
        {visible.map((row) => (
          <Card key={row.id}>
            <CardContent className="flex flex-col gap-2 p-4 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="font-semibold">{row.farmName} · {row.flockName}</p>
                <p className="text-sm text-muted-foreground">{row.date} · {row.birdType}{row.pilotTest ? ' · pilot test data' : ''}</p>
              </div>
              <p className="text-sm">Open {row.openingBirds} · deaths {row.deaths} · close {closingBirds(row)} · eggs {row.eggsCollected} · feed {row.feedKg} kg</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
