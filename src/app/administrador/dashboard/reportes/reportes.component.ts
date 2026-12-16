import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, finalize, switchMap } from 'rxjs';
import { ReportFilters, ReportResponse, ReportesService } from './reportes.service';

type ExportFormat = 'excel' | 'pdf' | 'csv' | 'json';

@Component({
  selector: 'app-reportes-admin',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './reportes.component.html',
  styleUrl: './reportes.component.css'
})
export class ReportesAdminComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly filterChanges = new Subject<ReportFilters>();
  report!: ReportResponse;
  private loadedFilters?: ReportFilters;
  filters: ReportFilters = this.defaultFilters();
  activeRange = '3M';
  loading = false;
  exporting: ExportFormat | '' = '';
  errorMessage = '';
  private readonly chartColors = ['#087f8c', '#f0a202', '#2364aa', '#7b9e3b', '#d1495b', '#635380', '#52a675', '#ed6a5a'];
  readonly disciplinas = [
    { id: '', nombre: 'Todas las disciplinas' },
    { id: '1', nombre: 'Fútbol' },
    { id: '2', nombre: 'Natación' },
    { id: '3', nombre: 'Tenis' },
    { id: '4', nombre: 'Gimnasio' },
    { id: '5', nombre: 'Básquet' },
    { id: '6', nombre: 'Vóley' },
    { id: '7', nombre: 'Atletismo' },
    { id: '8', nombre: 'Artes Marciales' }
  ];
  readonly ranges = [
    { key: '7D', days: 7 }, { key: '1M', days: 30 }, { key: '3M', days: 90 }, { key: '6M', days: 180 }, { key: '1A', days: 365 }
  ];

  constructor(private service: ReportesService) {}

  ngOnInit(): void {
    this.filterChanges.pipe(
      switchMap(filters => {
        this.loading = true;
        this.errorMessage = '';
        return this.service.obtener(filters).pipe(
          catchError(error => {
            this.errorMessage = error?.error?.message || 'No se pudo cargar el reporte.';
            return EMPTY;
          }),
          finalize(() => this.loading = false)
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(report => {
      this.report = report;
      this.loadedFilters = { ...report.filters };
    });
    this.loadReport();
  }

  loadReport(): void {
    if (this.filters.desde && this.filters.hasta && this.filters.desde > this.filters.hasta) {
      this.errorMessage = 'La fecha inicial no puede ser posterior a la fecha final.';
      return;
    }
    this.filterChanges.next({ ...this.filters });
  }

  applyRange(range: { key: string; days: number }): void {
    this.activeRange = range.key;
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - range.days + 1);
    this.filters.desde = this.toDate(start);
    this.filters.hasta = this.toDate(end);
    this.loadReport();
  }

  onFilterChange(): void { this.activeRange = ''; this.loadReport(); }

  canExport(): boolean {
    return !!this.report && !!this.loadedFilters && !this.loading && !this.exporting
      && this.filters.desde === this.loadedFilters.desde
      && this.filters.hasta === this.loadedFilters.hasta
      && this.filters.disciplina === this.loadedFilters.disciplina;
  }

  export(format: ExportFormat): void {
    if (!this.canExport() || !this.report || !this.loadedFilters) return;

    this.exporting = format;
    this.errorMessage = '';
    const snapshot: ReportResponse = { ...this.report, filters: { ...this.loadedFilters } };

    try {
      if (format === 'excel') this.exportExcel(snapshot);
      if (format === 'pdf') this.exportPdf(snapshot);
      if (format === 'csv') this.exportCsv(snapshot);
      if (format === 'json') this.exportJson(snapshot);
    } catch {
      this.errorMessage = 'No se pudo generar el archivo. Inténtalo nuevamente.';
    } finally {
      this.exporting = '';
    }
  }

  generate(): void { this.loadReport(); }

  /** Imprime la página exactamente como se ve — captura donut, barras y todos los gráficos CSS */
  printReport(): void {
    window.print();
  }

  /** Top 10 de recursos más solicitados (ranking resumido) */
  topResources(): { nombre: string; total: number }[] {
    return (this.report?.recursosMasSolicitados || []).filter(item => item.total > 0).slice(0, 10);
  }
  maxResource(): number { return Math.max(...this.topResources().map(item => item.total), 1); }
  attendanceGauge(): string {
    const pct = Math.min(Math.max(this.report?.metrics.promedioAsistencia || 0, 0), 100);
    return `conic-gradient(#438758 0deg ${pct * 3.6}deg, #e7edf1 ${pct * 3.6}deg 360deg)`;
  }
  bestWeek(): string {
    const weeks = this.report?.asistenciaSemanal || [];
    if (!weeks.length) return '—';
    const best = weeks.reduce((a, b) => (b.porcentaje > a.porcentaje ? b : a));
    return `${best.periodo} (${best.porcentaje}%)`;
  }
  bestDiscipline(): string {
    const list = (this.report?.atletasPorDisciplina || []).filter(item => item.total > 0);
    if (!list.length) return '—';
    const best = list.reduce((a, b) => ((b.pctAsistencia || 0) > (a.pctAsistencia || 0) ? b : a));
    return `${best.nombre} (${best.pctAsistencia || 0}%)`;
  }

  maxDiscipline(): number { return Math.max(...(this.report?.atletasPorDisciplina || []).map(item => item.total), 1); }
  maxRegistrations(): number { return Math.max(...(this.report?.registrosPorPeriodo || []).map(item => item.total), 1); }
  totalDiscipline(): number { return (this.report?.atletasPorDisciplina || []).reduce((total, item) => total + item.total, 0); }
  registrationHeight(value: number): number { return Math.max((value / this.maxRegistrations()) * 100, 3); }
  disciplineColor(index: number): string { return this.chartColors[index % this.chartColors.length]; }
  disciplineGradient(): string {
    const values = this.report?.atletasPorDisciplina || [];
    const total = values.reduce((sum, item) => sum + item.total, 0);
    if (!total) return 'conic-gradient(#e7edf1 0deg 360deg)';
    let cursor = 0;
    const stops = values.map((item, index) => {
      const next = cursor + (item.total / total) * 360;
      const stop = `${this.disciplineColor(index)} ${cursor}deg ${next}deg`;
      cursor = next;
      return stop;
    });
    return `conic-gradient(${stops.join(', ')})`;
  }

  /** Filas de indicadores generales, compartidas por Excel, CSV y PDF */
  private metricRows(report: ReportResponse): [string, string | number][] {
    return [
      ['Total atletas', report.metrics.totalAtletas],
      ['Promedio asistencia', `${report.metrics.promedioAsistencia}%`],
      ['Recursos en uso', report.metrics.recursosEnUso],
      ['Solicitudes resueltas', report.metrics.solicitudesResueltas],
      ['Entrenamientos realizados', report.metrics.entrenamientosRealizados],
      ['Noticias publicadas', report.metrics.noticiasPublicadas],
      ['Eventos organizados', report.metrics.eventosOrganizados]
    ];
  }

  private exportExcel(report: ReportResponse): void {
    const sheets = [
      { name: 'Resumen', rows: [
        ['REPORTE ESTADÍSTICO - AVELLANEDA FC'],
        ['Generado', new Date().toLocaleString('es-AR')],
        ['Desde', report.filters.desde],
        ['Hasta', report.filters.hasta],
        ['Disciplina', this.disciplineName(report.filters.disciplina)],
        [], ['Indicador', 'Valor'],
        ...this.metricRows(report)
      ] },
      { name: 'Disciplinas', rows: [['Disciplina', 'Atletas', '% Asistencia'], ...report.atletasPorDisciplina.map(item => [item.nombre, item.total, `${item.pctAsistencia || 0}%`])] },
      { name: 'Tendencia', rows: [['Semana', 'Atletas registrados'], ...report.registrosPorPeriodo.map(item => [item.periodo, item.total])] },
      { name: 'Asistencia semanal', rows: [['Semana', '% Asistencia'], ...report.asistenciaSemanal.map(item => [item.periodo, `${item.porcentaje}%`])] },
      { name: 'Ranking recursos', rows: [['Puesto', 'Recurso', 'Cantidad'], ...report.recursosMasSolicitados.map((item, i) => [i + 1, item.nombre, item.total])] }
    ];
    this.downloadBlob(this.createXlsx(sheets), this.fileName('xlsx'));
  }

  private exportCsv(report: ReportResponse): void {
    const rows: unknown[][] = [
      ['REPORTE ESTADÍSTICO - AVELLANEDA FC'],
      ['Desde', report.filters.desde],
      ['Hasta', report.filters.hasta],
      ['Disciplina', this.disciplineName(report.filters.disciplina)],
      [], ['Indicador', 'Valor'],
      ...this.metricRows(report),
      [], ['Atletas por disciplina', 'Total', '% Asistencia'],
      ...report.atletasPorDisciplina.map(item => [item.nombre, item.total, `${item.pctAsistencia || 0}%`]),
      [], ['Puesto', 'Recurso más solicitado', 'Cantidad'],
      ...report.recursosMasSolicitados.map((item, i) => [i + 1, item.nombre, item.total]),
      [], ['Altas por semana', 'Total'],
      ...report.registrosPorPeriodo.map(item => [item.periodo, item.total])
    ];
    const csv = rows.map(row => row.map(value => this.csvCell(value)).join(',')).join('\r\n');
    this.downloadBlob(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }), this.fileName('csv'));
  }

  private exportJson(report: ReportResponse): void {
    const json = JSON.stringify({ generadoEn: new Date().toISOString(), ...report }, null, 2);
    this.downloadBlob(new Blob([json], { type: 'application/json;charset=utf-8' }), this.fileName('json'));
  }

  /**
   * PDF limpio del reporte: encabezado con filtros activos, tarjetas de
   * indicadores, gráficos (cada uno en su área reservada, sin superponerse)
   * y rankings resumidos. No incluye listados fila por fila.
   */
  private exportPdf(report: ReportResponse): void {
    const P: string[][] = [[]];
    const cur = () => P[P.length - 1];
    const navy: [number, number, number] = [0.09, 0.25, 0.46];

    const rect = (x: number, y: number, w: number, h: number, r: number, g: number, b: number) =>
      cur().push(`${r} ${g} ${b} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
    const line = (x1: number, y1: number, x2: number, y2: number, r: number, g: number, b: number, lw = 0.5) =>
      cur().push(`${r} ${g} ${b} RG ${lw} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
    const txt = (text: string, x: number, y: number, size: number, r: number, g: number, b: number, bold = false) =>
      cur().push(`${r} ${g} ${b} rg BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${this.pdfString(text)}) Tj ET`);
    // Ancho aproximado de Helvetica para alinear a la derecha / truncar
    const textWidth = (text: string, size: number) => text.length * size * 0.5;
    const fit = (text: string, size: number, maxWidth: number) => {
      if (textWidth(text, size) <= maxWidth) return text;
      const chars = Math.max(3, Math.floor(maxWidth / (size * 0.5)) - 1);
      return text.substring(0, chars) + '…';
    };
    const txtRight = (text: string, right: number, y: number, size: number, r: number, g: number, b: number, bold = false) =>
      txt(text, right - textWidth(text, size), y, size, r, g, b, bold);

    const pageHeader = (title: string, subtitle: string) => {
      rect(0, 778, 595, 64, navy[0], navy[1], navy[2]);
      txt('AVELLANEDA FC', 40, 815, 18, 1, 1, 1, true);
      txt(title, 40, 796, 10, 1, 1, 1);
      txtRight(subtitle, 555, 796, 8, 0.85, 0.9, 1);
    };

    /** Tarjeta de gráfico con título; devuelve el borde superior del área útil */
    const card = (x: number, y: number, w: number, h: number, title: string, subtitle = ''): number => {
      const top = y + h;
      rect(x, y, w, h, 1, 1, 1);
      line(x, y, x + w, y, 0.86, 0.9, 0.9);
      line(x, top, x + w, top, 0.86, 0.9, 0.9);
      line(x, y, x, top, 0.86, 0.9, 0.9);
      line(x + w, y, x + w, top, 0.86, 0.9, 0.9);
      txt(title, x + 12, top - 20, 10, navy[0], navy[1], navy[2], true);
      if (subtitle) txt(subtitle, x + 12, top - 31, 6.5, 0.5, 0.55, 0.57);
      line(x + 12, top - 37, x + w - 12, top - 37, 0.86, 0.9, 0.9);
      return top - 48;
    };

    const colors: [number, number, number][] = [
      [0.03, 0.50, 0.55], [0.94, 0.63, 0.01], [0.14, 0.39, 0.67], [0.48, 0.62, 0.23],
      [0.82, 0.29, 0.36], [0.39, 0.33, 0.50], [0.32, 0.65, 0.46], [0.93, 0.42, 0.35]
    ];
    const empty = (x: number, y: number, msg: string) => txt(msg, x, y, 7.5, 0.55, 0.6, 0.62);

    // ── PÁGINA 1: encabezado, filtros activos e indicadores ─────────────
    const generado = new Date().toLocaleString('es-AR');
    pageHeader('Reporte estadistico del club', `Generado: ${generado}`);

    rect(40, 726, 515, 40, 0.95, 0.97, 0.98);
    txt('FILTROS APLICADOS', 52, 753, 7, 0.45, 0.5, 0.52, true);
    txt(`Desde: ${report.filters.desde || 'sin limite'}`, 52, 737, 9, 0.18, 0.24, 0.27);
    txt(`Hasta: ${report.filters.hasta || 'sin limite'}`, 200, 737, 9, 0.18, 0.24, 0.27);
    txt(`Disciplina: ${this.disciplineName(report.filters.disciplina)}`, 348, 737, 9, 0.18, 0.24, 0.27);

    txt('Indicadores generales', 40, 700, 11, navy[0], navy[1], navy[2], true);
    const metrics = this.metricRows(report);
    const cardW = (515 - 3 * 10) / 4;
    metrics.forEach(([label, value], i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const cx = 40 + col * (cardW + 10);
      const cy = 636 - row * 58;
      const [cr, cg, cb] = colors[i % colors.length];
      rect(cx, cy, cardW, 50, 0.95, 0.97, 0.98);
      rect(cx, cy + 47, cardW, 3, cr, cg, cb);
      txt(String(label), cx + 9, cy + 30, 7.5, 0.41, 0.49, 0.51);
      txt(String(value), cx + 9, cy + 11, 15, navy[0], navy[1], navy[2], true);
    });

    // ── Gráficos: 2 filas x 2 columnas, áreas fijas sin superposición ──
    const chartW = 252;
    const chartH = 196;
    const leftX = 40;
    const rightX = 303;
    const row1Y = 560 - chartH;          // 364 .. 560
    const row2Y = row1Y - 16 - chartH;   // 152 .. 348

    // 1) Atletas por disciplina (barras horizontales)
    const disc = report.atletasPorDisciplina.filter(d => d.total > 0).slice(0, 8);
    let top = card(leftX, row1Y, chartW, chartH, 'Atletas por disciplina', 'Cantidad de atletas registrados');
    if (disc.length) {
      const maxDisc = Math.max(...disc.map(d => d.total), 1);
      disc.forEach((d, i) => {
        const y = top - 4 - i * 18;
        const [cr, cg, cb] = colors[i % colors.length];
        txt(fit(d.nombre, 7.5, 170), leftX + 12, y, 7.5, 0.2, 0.28, 0.32);
        txtRight(String(d.total), leftX + chartW - 12, y, 7.5, 0.2, 0.28, 0.32, true);
        rect(leftX + 12, y - 9, Math.max(3, (d.total / maxDisc) * (chartW - 24)), 5, cr, cg, cb);
      });
    } else empty(leftX + 12, top - 8, 'Sin atletas para los filtros seleccionados.');

    // 2) Tendencia de asistencia semanal (%)
    const att = report.asistenciaSemanal.slice(-8);
    top = card(rightX, row1Y, chartW, chartH, 'Tendencia de asistencia (%)', 'Porcentaje de presentes por semana');
    if (att.length) {
      const plotBottom = row1Y + 24;
      const plotHeight = top - plotBottom - 14;
      const plotLeft = rightX + 34;
      const plotWidth = chartW - 46;
      [0, 50, 100].forEach(v => {
        const vy = plotBottom + (v / 100) * plotHeight;
        line(plotLeft, vy, plotLeft + plotWidth, vy, 0.9, 0.92, 0.93, 0.3);
        txtRight(`${v}%`, plotLeft - 4, vy - 2, 5.5, 0.6, 0.6, 0.6);
      });
      const step = plotWidth / att.length;
      const barW = Math.max(8, Math.min(20, step - 8));
      att.forEach((a, i) => {
        const bx = plotLeft + i * step + (step - barW) / 2;
        const bh = Math.max(2, (Math.min(a.porcentaje, 100) / 100) * plotHeight);
        rect(bx, plotBottom, barW, bh, 0.14, 0.39, 0.67);
        txt(`${a.porcentaje}%`, bx + barW / 2 - textWidth(`${a.porcentaje}%`, 5.5) / 2, plotBottom + bh + 3, 5.5, 0.2, 0.28, 0.32, true);
        txt(a.periodo, bx + barW / 2 - textWidth(a.periodo, 5.5) / 2, plotBottom - 10, 5.5, 0.5, 0.5, 0.5);
      });
    } else empty(rightX + 12, top - 8, 'Sin asistencias registradas en el periodo.');

    // 3) Distribución por disciplina (donut + leyenda en columnas separadas)
    const donut = report.atletasPorDisciplina.filter(d => d.total > 0).slice(0, 8);
    top = card(leftX, row2Y, chartW, chartH, 'Distribucion por disciplina', 'Participacion de cada disciplina sobre el total');
    if (donut.length) {
      const total = donut.reduce((s, d) => s + d.total, 0);
      const cx = leftX + 66;
      const cy = row2Y + (top - row2Y) / 2 + 2;
      this.drawPdfDonut(cur(), cx, cy, 48, 25, donut.map((d, i) => ({ value: d.total, total, color: colors[i % colors.length] })));
      donut.forEach((d, i) => {
        const ly = top - 4 - i * 16;
        const [cr, cg, cb] = colors[i % colors.length];
        rect(leftX + 128, ly - 1, 7, 7, cr, cg, cb);
        txt(fit(`${d.nombre} (${d.total})`, 6.5, chartW - 150), leftX + 140, ly, 6.5, 0.2, 0.28, 0.32);
      });
    } else empty(leftX + 12, top - 8, 'Sin atletas para los filtros seleccionados.');

    // 4) Altas de atletas por semana
    const regs = report.registrosPorPeriodo.slice(-8);
    top = card(rightX, row2Y, chartW, chartH, 'Altas de atletas por semana', 'Nuevos atletas registrados');
    if (regs.length) {
      const plotBottom = row2Y + 24;
      const plotHeight = top - plotBottom - 14;
      const plotLeft = rightX + 20;
      const plotWidth = chartW - 32;
      const maxReg = Math.max(...regs.map(r => r.total), 1);
      line(plotLeft, plotBottom, plotLeft + plotWidth, plotBottom, 0.8, 0.84, 0.86, 0.5);
      const step = plotWidth / regs.length;
      const barW = Math.max(8, Math.min(20, step - 8));
      regs.forEach((r, i) => {
        const bx = plotLeft + i * step + (step - barW) / 2;
        const bh = Math.max(2, (r.total / maxReg) * plotHeight);
        rect(bx, plotBottom, barW, bh, 0.03, 0.50, 0.55);
        txt(String(r.total), bx + barW / 2 - textWidth(String(r.total), 5.5) / 2, plotBottom + bh + 3, 5.5, 0.2, 0.28, 0.32, true);
        txt(r.periodo, bx + barW / 2 - textWidth(r.periodo, 5.5) / 2, plotBottom - 10, 5.5, 0.5, 0.5, 0.5);
      });
    } else empty(rightX + 12, top - 8, 'Sin altas de atletas en el periodo.');

    // ── PÁGINA 2: resúmenes y rankings ─────────────────────────────────
    P.push([]);
    pageHeader('Resumenes y rankings', `Periodo: ${report.filters.desde || '-'} al ${report.filters.hasta || '-'}`);

    // Asistencia general (promedio)
    top = card(40, 630, 515, 120, 'Asistencia general', 'Promedio de asistencia a entrenamientos del periodo');
    const pct = Math.min(Math.max(report.metrics.promedioAsistencia || 0, 0), 100);
    txt(`${report.metrics.promedioAsistencia}%`, 52, top - 30, 30, navy[0], navy[1], navy[2], true);
    txt('asistencia promedio', 52, top - 44, 8, 0.45, 0.5, 0.52);
    rect(200, top - 30, 340, 10, 0.9, 0.93, 0.94);
    rect(200, top - 30, (pct / 100) * 340, 10, 0.26, 0.53, 0.35);
    txt(`Entrenamientos realizados: ${report.metrics.entrenamientosRealizados}`, 200, top - 50, 8, 0.24, 0.31, 0.34);
    txt(`Mejor semana: ${this.bestWeekOf(report)}`, 200, top - 63, 8, 0.24, 0.31, 0.34);

    // Ranking de recursos más solicitados (top 10)
    const ranking = report.recursosMasSolicitados.filter(r => r.total > 0).slice(0, 10);
    const rankH = 62 + Math.max(1, ranking.length) * 22;
    const rankY = 610 - rankH;
    top = card(40, rankY, 515, rankH, 'Ranking de recursos mas solicitados', 'Unidades pedidas en solicitudes aprobadas y entregadas');
    if (ranking.length) {
      const maxRes = Math.max(...ranking.map(r => r.total), 1);
      ranking.forEach((r, i) => {
        const y = top - 6 - i * 22;
        const [cr, cg, cb] = colors[i % colors.length];
        rect(52, y - 4, 16, 14, i < 3 ? navy[0] : 0.92, i < 3 ? navy[1] : 0.94, i < 3 ? navy[2] : 0.95);
        txt(String(i + 1), 57 - (i >= 9 ? 2 : 0), y, 7.5, i < 3 ? 1 : 0.3, i < 3 ? 1 : 0.35, i < 3 ? 1 : 0.38, true);
        txt(fit(r.nombre, 8, 170), 78, y, 8, 0.2, 0.28, 0.32);
        rect(260, y - 1, Math.max(3, (r.total / maxRes) * 250), 7, cr, cg, cb);
        txtRight(String(r.total), 545, y, 8, 0.2, 0.28, 0.32, true);
      });
    } else empty(52, top - 8, 'No hay solicitudes de recursos resueltas en el periodo.');

    // Ranking de disciplinas por asistencia
    const discRank = report.atletasPorDisciplina
      .filter(d => d.total > 0)
      .sort((a, b) => (b.pctAsistencia || 0) - (a.pctAsistencia || 0))
      .slice(0, 8);
    const dH = 62 + Math.max(1, discRank.length) * 20;
    const dY = rankY - 20 - dH;
    if (dY > 50) {
      top = card(40, dY, 515, dH, 'Ranking de disciplinas por asistencia', 'Porcentaje promedio de asistencia de sus atletas');
      if (discRank.length) {
        discRank.forEach((d, i) => {
          const y = top - 6 - i * 20;
          txt(`${i + 1}.`, 52, y, 8, 0.3, 0.35, 0.38, true);
          txt(fit(d.nombre, 8, 170), 70, y, 8, 0.2, 0.28, 0.32);
          rect(260, y - 1, Math.max(3, ((d.pctAsistencia || 0) / 100) * 250), 7, 0.26, 0.53, 0.35);
          txtRight(`${d.pctAsistencia || 0}%`, 545, y, 8, 0.2, 0.28, 0.32, true);
        });
      } else empty(52, top - 8, 'Sin datos de asistencia por disciplina.');
    }

    // ── Pie de página ───────────────────────────────────────────────
    P.forEach((page, idx) => {
      page.push(`0.86 0.9 0.9 RG 0.5 w 40 38 m 555 38 l S`);
      page.push(`0.48 0.53 0.55 rg BT /F1 7.5 Tf 40 26 Td (${this.pdfString(`Avellaneda FC  |  Reporte estadistico  |  Pagina ${idx + 1} de ${P.length}`)}) Tj ET`);
    });

    this.downloadBlob(this.createPdf(P), this.fileName('pdf'));
  }

  private bestWeekOf(report: ReportResponse): string {
    const weeks = report.asistenciaSemanal || [];
    if (!weeks.length) return '-';
    const best = weeks.reduce((a, b) => (b.porcentaje > a.porcentaje ? b : a));
    return `${best.periodo} (${best.porcentaje}%)`;
  }

  /**
   * Dibuja un gráfico de torta/donut en el PDF usando curvas de Bézier.
   * PDF no tiene un operador arc nativo, por eso se aproxima con Bézier cúbicas.
   * Se usa la fórmula k = (4/3)*tan(θ/4) para los puntos de control.
   *
   * @param page   - Array de comandos de la página actual
   * @param cx     - Centro X del donut en coordenadas PDF
   * @param cy     - Centro Y del donut en coordenadas PDF
   * @param R      - Radio exterior
   * @param rInner - Radio interior (agujero del donut). 0 = torta sólida
   * @param slices - Array de { value, total, color }
   */
  private drawPdfDonut(
    page: string[],
    cx: number, cy: number,
    R: number, rInner: number,
    slices: { value: number; total: number; color: [number, number, number] }[]
  ): void {
    const TAU = 2 * Math.PI;

    // Convierte un ángulo y radio a coordenadas cartesianas PDF
    const pt = (angle: number, radius: number) => ({
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius
    });

    // Aproxima un arco con una serie de curvas de Bézier cúbicas (máx 90° por segmento)
    const arcPath = (startAngle: number, endAngle: number, radius: number): string => {
      const segments: string[] = [];
      const steps = Math.ceil(Math.abs(endAngle - startAngle) / (Math.PI / 2));
      const step = (endAngle - startAngle) / steps;

      for (let s = 0; s < steps; s++) {
        const a0 = startAngle + s * step;
        const a1 = a0 + step;
        const k = (4 / 3) * Math.tan(step / 4);

        const p0 = pt(a0, radius);
        const p3 = pt(a1, radius);

        // Puntos de control tangentes al círculo
        const p1 = {
          x: p0.x - Math.sin(a0) * radius * k,
          y: p0.y + Math.cos(a0) * radius * k
        };
        const p2 = {
          x: p3.x + Math.sin(a1) * radius * k,
          y: p3.y - Math.cos(a1) * radius * k
        };

        const fmt = (n: number) => n.toFixed(3);
        segments.push(
          `${fmt(p1.x)} ${fmt(p1.y)} ${fmt(p2.x)} ${fmt(p2.y)} ${fmt(p3.x)} ${fmt(p3.y)} c`
        );
      }
      return segments.join(' ');
    };

    let startAngle = -Math.PI / 2; // Empieza desde arriba (12 en punto)

    slices.forEach(slice => {
      if (slice.value <= 0) return;
      const angle = (slice.value / slice.total) * TAU;
      const endAngle = startAngle + angle;
      const [r, g, b] = slice.color;

      const start = pt(startAngle, R);
      const fmt = (n: number) => n.toFixed(3);

      // Color del sector
      page.push(`${r} ${g} ${b} rg`);

      // Path: mueve al borde exterior, dibuja arco exterior, línea al centro (o radio interior)
      if (rInner > 0) {
        // Donut: arco exterior → arco interior (en sentido inverso)
        const innerStart = pt(endAngle, rInner);
        const innerEnd   = pt(startAngle, rInner);

        page.push([
          `${fmt(start.x)} ${fmt(start.y)} m`,           // Mueve a inicio del arco exterior
          arcPath(startAngle, endAngle, R),               // Arco exterior
          `${fmt(innerStart.x)} ${fmt(innerStart.y)} l`,  // Línea al radio interior
          arcPath(endAngle, startAngle, rInner),          // Arco interior (inverso)
          `${fmt(innerEnd.x)} ${fmt(innerEnd.y)} l`,      // Cierra al inicio
          'f'                                             // Rellena
        ].join(' '));
      } else {
        // Torta sólida: desde el centro
        page.push([
          `${fmt(cx)} ${fmt(cy)} m`,
          `${fmt(start.x)} ${fmt(start.y)} l`,
          arcPath(startAngle, endAngle, R),
          'f'
        ].join(' '));
      }

      // Etiqueta: % en el centro de cada sector (solo si el sector es suficientemente grande)
      const pct = Math.round((slice.value / slice.total) * 100);
      if (pct >= 5) {
        const midAngle = startAngle + angle / 2;
        const labelRadius = rInner > 0 ? (R + rInner) / 2 : R * 0.6;
        const lp = pt(midAngle, labelRadius);
        const fontSize = pct >= 10 ? 6 : 5;
        page.push(`1 1 1 rg BT /F2 ${fontSize} Tf ${fmt(lp.x - 6)} ${fmt(lp.y - 3)} Td (${pct}%) Tj ET`);
      }

      startAngle = endAngle;
    });

    // Borde exterior del donut (stroke fino)
    const startOuter = pt(-Math.PI / 2, R);
    page.push(`0.8 0.85 0.87 RG 0.5 w ${startOuter.x.toFixed(3)} ${startOuter.y.toFixed(3)} m ${arcPath(-Math.PI / 2, TAU - Math.PI / 2, R)} s`);
  }

  private createXlsx(sheets: { name: string; rows: unknown[][] }[]): Blob {
    const sheetOverrides = sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('');
    const sheetRelations = sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('');
    const workbookSheets = sheets.map((sheet, index) => `<sheet name="${this.xmlEscape(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('');
    const entries = [
      { name: '[Content_Types].xml', content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheetOverrides}</Types>` },
      { name: '_rels/.rels', content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${workbookSheets}</sheets></workbook>` },
      { name: 'xl/_rels/workbook.xml.rels', content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheetRelations}</Relationships>` },
      ...sheets.map((sheet, index) => ({ name: `xl/worksheets/sheet${index + 1}.xml`, content: this.worksheetXml(sheet.rows) }))
    ];
    const zipBytes = this.storeZip(entries);
    return new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  private worksheetXml(rows: unknown[][]): string {
    const columnName = (column: number): string => {
      let name = '';
      while (column > 0) {
        const remainder = (column - 1) % 26;
        name = String.fromCharCode(65 + remainder) + name;
        column = Math.floor((column - 1) / 26);
      }
      return name;
    };
    const xmlRows = rows.map((row, rowIndex) => {
      const cells = row.map((value, columnIndex) => {
        const reference = `${columnName(columnIndex + 1)}${rowIndex + 1}`;
        if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${reference}" t="n"><v>${value}</v></c>`;
        return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${this.xmlEscape(String(value ?? ''))}</t></is></c>`;
      }).join('');
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    }).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${xmlRows}</sheetData></worksheet>`;
  }

  private storeZip(entries: { name: string; content: string }[]): Uint8Array {
    const encoder = new TextEncoder();
    const encoded = entries.map(entry => ({ name: encoder.encode(entry.name), data: encoder.encode(entry.content) }));
    const crcTable = new Uint32Array(256);
    for (let index = 0; index < crcTable.length; index++) {
      let value = index;
      for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      crcTable[index] = value >>> 0;
    }
    const crc32 = (data: Uint8Array): number => {
      let crc = 0xffffffff;
      data.forEach(byte => { crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8); });
      return (crc ^ 0xffffffff) >>> 0;
    };
    const localLength = encoded.reduce((sum, entry) => sum + 30 + entry.name.length + entry.data.length, 0);
    const centralLength = encoded.reduce((sum, entry) => sum + 46 + entry.name.length, 0);
    const output = new Uint8Array(localLength + centralLength + 22);
    const view = new DataView(output.buffer);
    let offset = 0;
    const centralEntries: { entry: typeof encoded[number]; checksum: number; localOffset: number }[] = [];

    encoded.forEach(entry => {
      const localOffset = offset;
      const checksum = crc32(entry.data);
      view.setUint32(offset, 0x04034b50, true);
      view.setUint16(offset + 4, 20, true);
      view.setUint16(offset + 6, 0x0800, true);
      view.setUint16(offset + 8, 0, true);
      view.setUint32(offset + 14, checksum, true);
      view.setUint32(offset + 18, entry.data.length, true);
      view.setUint32(offset + 22, entry.data.length, true);
      view.setUint16(offset + 26, entry.name.length, true);
      offset += 30;
      output.set(entry.name, offset);
      offset += entry.name.length;
      output.set(entry.data, offset);
      offset += entry.data.length;
      centralEntries.push({ entry, checksum, localOffset });
    });

    const centralOffset = offset;
    centralEntries.forEach(({ entry, checksum, localOffset }) => {
      view.setUint32(offset, 0x02014b50, true);
      view.setUint16(offset + 4, 20, true);
      view.setUint16(offset + 6, 20, true);
      view.setUint16(offset + 8, 0x0800, true);
      view.setUint16(offset + 10, 0, true);
      view.setUint32(offset + 16, checksum, true);
      view.setUint32(offset + 20, entry.data.length, true);
      view.setUint32(offset + 24, entry.data.length, true);
      view.setUint16(offset + 28, entry.name.length, true);
      view.setUint32(offset + 42, localOffset, true);
      offset += 46;
      output.set(entry.name, offset);
      offset += entry.name.length;
    });

    view.setUint32(offset, 0x06054b50, true);
    view.setUint16(offset + 8, encoded.length, true);
    view.setUint16(offset + 10, encoded.length, true);
    view.setUint32(offset + 12, centralLength, true);
    view.setUint32(offset + 16, centralOffset, true);
    return output;
  }

  private createPdf(pages: string[][]): Blob {
    const objects: string[] = [];
    objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    const pageReferences: string[] = [];
    pages.forEach((commands, index) => {
      const pageId = 5 + index * 2;
      const contentId = pageId + 1;
      pageReferences.push(`${pageId} 0 R`);
      const stream = commands.join('\n');
      objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
      objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    });
    objects[2] = `<< /Type /Pages /Kids [${pageReferences.join(' ')}] /Count ${pages.length} >>`;

    let source = '%PDF-1.4\n';
    const offsets = new Array<number>(objects.length).fill(0);
    for (let objectId = 1; objectId < objects.length; objectId++) {
      offsets[objectId] = source.length;
      source += `${objectId} 0 obj\n${objects[objectId]}\nendobj\n`;
    }
    const xrefOffset = source.length;
    source += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
    for (let objectId = 1; objectId < objects.length; objectId++) source += `${String(offsets[objectId]).padStart(10, '0')} 00000 n \n`;
    source += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    const bytes = new TextEncoder().encode(source);
    return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  }

  private pdfString(value: string): string {
    const extensionChars = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
    return Array.from(value).map(character => {
      const code = character.codePointAt(0) || 32;
      const extensionIndex = extensionChars.indexOf(character);
      const byte = extensionIndex >= 0 ? 0x80 + extensionIndex : code;
      if (byte < 32) return ' ';
      if (byte > 126) return `\\${byte.toString(8).padStart(3, '0')}`;
      if (character === '(' || character === ')' || character === '\\') return `\\${character}`;
      return character;
    }).join('');
  }

  private xmlEscape(value: string): string {
    return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character] || character)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  }

  private csvCell(value: unknown): string {
    let text = String(value ?? '');
    if (typeof value === 'string' && /^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }

  private downloadBlob(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private fileName(extension: string): string {
    const filters = this.loadedFilters || this.filters;
    return `reporte-avellaneda-fc_${filters.desde}_${filters.hasta}.${extension}`;
  }

  private disciplineName(id: string): string {
    return this.disciplinas.find(item => item.id === id)?.nombre || 'Todas las disciplinas';
  }

  private defaultFilters(): ReportFilters {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - 89);
    return { desde: this.toDate(start), hasta: this.toDate(end), disciplina: '' };
  }

  private toDate(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }
}
