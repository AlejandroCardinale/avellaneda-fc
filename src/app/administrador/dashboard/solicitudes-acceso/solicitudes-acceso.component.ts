import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime } from 'rxjs';
import { PaginationComponent } from '../shared/pagination.component';
import { ConfirmDialogComponent } from '../shared/confirm-dialog.component';
import { environment } from '../../../../environments/environment';

interface SolicitudAcceso {
  id: number;
  nombre: string;
  apellido: string;
  email: string;
  telefono?: string;
  rol: string;
  estado_registro: 'pendiente' | 'aprobado' | 'rechazado';
  creado_en: string;
  deporte?: string;
  dni?: string;
  numero_socio?: string;
  posicion?: string;
  categoria?: string;
  especialidad?: string;
  licencia?: string;
}

@Component({
  selector: 'app-solicitudes-acceso',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginationComponent, ConfirmDialogComponent],
  templateUrl: './solicitudes-acceso.component.html',
  styleUrl: './solicitudes-acceso.component.css'
})
export class SolicitudesAccesoComponent implements OnInit {
  solicitudes: SolicitudAcceso[] = [];
  loading = false;
  procesando = new Set<number>();
  estadoFiltro = 'pendiente';
  filtros = ['pendiente', 'aprobado', 'rechazado'];
  successMsg = '';
  errorMsg = '';

  // Paginación, búsqueda y orden (en lugar del scroll continuo)
  page = 1;
  pageSize = 10;
  total = 0;
  totalPages = 1;
  search = '';
  orden = 'reciente';
  ordenes = [
    { value: 'reciente', label: 'Más recientes' },
    { value: 'antiguo', label: 'Más antiguas' },
    { value: 'nombre_asc', label: 'Apellido A-Z' },
    { value: 'nombre_desc', label: 'Apellido Z-A' }
  ];
  private search$ = new Subject<void>();

  private readonly API = `${environment.apiUrl}/solicitudes-acceso`;

  constructor(private http: HttpClient) { }

  ngOnInit(): void {
    this.search$.pipe(debounceTime(300)).subscribe(() => { this.page = 1; this.cargar(); });
    this.cargar();
  }

  cargar(): void {
    this.loading = true;
    this.errorMsg = '';
    const params = new HttpParams()
      .set('estado', this.estadoFiltro)
      .set('search', this.search.trim())
      .set('orden', this.orden)
      .set('page', String(this.page))
      .set('pageSize', String(this.pageSize));
    this.http.get<{ data: SolicitudAcceso[]; total: number; page: number; totalPages: number }>(this.API, { params }).subscribe({
      next: res => {
        this.solicitudes = res.data;
        this.total = res.total;
        this.totalPages = res.totalPages;
        // Si al aprobar/rechazar se vació la última página, volver a la anterior
        if (this.page > res.totalPages) { this.page = res.totalPages; this.cargar(); return; }
        this.loading = false;
      },
      error: () => { this.loading = false; this.errorMsg = 'No se pudieron cargar las solicitudes.'; }
    });
  }

  cambiarFiltro(estado: string): void {
    this.estadoFiltro = estado;
    this.page = 1;
    this.cargar();
  }

  onSearchChange(): void { this.search$.next(); }

  onOrdenChange(): void { this.page = 1; this.cargar(); }

  irAPagina(page: number): void { this.page = page; this.cargar(); }

  aprobar(id: number): void {
    this.procesando.add(id);
    this.http.patch(`${this.API}/${id}/aprobar`, {}).subscribe({
      next: () => { this.procesando.delete(id); this.mostrarExito('Cuenta aprobada ✅'); this.cargar(); },
      error: (err) => { this.procesando.delete(id); this.errorMsg = err?.error?.message || 'No se pudo aprobar la solicitud.'; }
    });
  }

  // Solicitud pendiente de confirmación de rechazo (abre el modal)
  aRechazar: SolicitudAcceso | null = null;

  pedirRechazo(s: SolicitudAcceso): void { this.aRechazar = s; }

  confirmarRechazo(): void {
    if (!this.aRechazar) return;
    const id = this.aRechazar.id;
    this.aRechazar = null;
    this.rechazar(id);
  }

  rechazar(id: number): void {
    this.procesando.add(id);
    this.http.patch(`${this.API}/${id}/rechazar`, {}).subscribe({
      next: () => { this.procesando.delete(id); this.mostrarExito('Solicitud rechazada'); this.cargar(); },
      error: () => { this.procesando.delete(id); }
    });
  }

  esProcesando(id: number): boolean { return this.procesando.has(id); }

  getInitials(s: SolicitudAcceso): string {
    return `${s.nombre.charAt(0)}${s.apellido.charAt(0)}`.toUpperCase();
  }

  private mostrarExito(msg: string): void {
    this.successMsg = msg;
    setTimeout(() => this.successMsg = '', 3000);
  }
}
