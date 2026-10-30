import { CommonModule } from '@angular/common';
import { Component, HostListener, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../services/auth.service';
import {
  ActualizarPerfilPayload,
  AtletaPerfil,
  AtletaService,
  EntrenamientoAtleta,
  ResumenAsistencias
} from './atleta.service';

type AtletaView = 'inicio' | 'entrenamientos' | 'asistencias' | 'perfil';

@Component({
  selector: 'app-atleta',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './atleta.component.html',
  styleUrl: './atleta.component.css'
})
export class AtletaComponent implements OnInit {
  view: AtletaView = 'inicio';

  perfil: AtletaPerfil | null = null;
  entrenamientos: EntrenamientoAtleta[] = [];
  asistencias: ResumenAsistencias | null = null;

  loading = true;
  entrenamientosLoading = true;
  asistenciasLoading = true;
  saving = false;
  errorMessage = '';
  successMessage = '';
  entrenamientosError = '';
  asistenciasError = '';

  // Formulario de edición de perfil
  perfilForm: ActualizarPerfilPayload = {
    nombre: '',
    apellido: '',
    email: '',
    telefono: '',
    direccion: '',
    password_actual: '',
    password_nueva: ''
  };
  cambiandoPassword = false;

  // Filtro entrenamientos
  filtroEstado: string = 'todos';
  private attendanceRequestId = 0;

  constructor(
    public authService: AuthService,
    private atletaService: AtletaService,
    private router: Router
  ) {}

  ngOnInit(): void {
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }
    if (!this.authService.isAtleta()) {
      if (this.authService.isAdmin()) this.router.navigate(['/administrador']);
      else if (this.authService.isEntrenador()) this.router.navigate(['/entrenador']);
      else this.router.navigate(['/inicio']);
      return;
    }
    this.loadAll();
  }

  loadAll(): void {
    this.loading = true;
    this.atletaService.getPerfil().subscribe({
      next: p => {
        this.perfil = p;
        this.perfilForm = {
          nombre: p.nombre,
          apellido: p.apellido,
          email: p.email,
          telefono: p.telefono || '',
          direccion: p.direccion || '',
          password_actual: '',
          password_nueva: ''
        };
        this.loading = false;
      },
      error: err => {
        this.errorMessage = err?.error?.message || 'No se pudo cargar el perfil.';
        this.loading = false;
      }
    });

    this.atletaService.getEntrenamientos().subscribe({
      next: e => {
        this.entrenamientos = e;
        this.entrenamientosLoading = false;
      },
      error: err => {
        this.entrenamientosError = err?.error?.message || 'No se pudieron cargar los entrenamientos.';
        this.entrenamientosLoading = false;
      }
    });

    this.loadAttendance();
  }

  private loadAttendance(): void {
    const requestId = ++this.attendanceRequestId;
    this.asistenciasLoading = true;
    this.asistenciasError = '';
    this.atletaService.getAsistencias().subscribe({
      next: a => {
        if (requestId !== this.attendanceRequestId) return;
        this.asistencias = a;
        this.asistenciasLoading = false;
      },
      error: err => {
        if (requestId !== this.attendanceRequestId) return;
        this.asistenciasError = err?.error?.message || 'No se pudo cargar el historial de asistencias.';
        this.asistenciasLoading = false;
      }
    });
  }

  @HostListener('window:focus')
  refreshAttendanceOnFocus(): void {
    if (this.view === 'asistencias' && this.authService.isAtleta()) {
      this.loadAttendance();
    }
  }

  setView(v: AtletaView): void {
    this.view = v;
    this.errorMessage = '';
    this.successMessage = '';
    if (v === 'asistencias' && this.asistencias) this.loadAttendance();
  }

  get entrenamientosFiltrados(): EntrenamientoAtleta[] {
    if (this.filtroEstado === 'todos') return this.entrenamientos;
    return this.entrenamientos.filter(e => e.estado === this.filtroEstado);
  }

  get proximosEntrenamientos(): EntrenamientoAtleta[] {
    return this.entrenamientos
      .filter(e => e.estado === 'programada' && new Date(e.fecha_hora) >= new Date())
      .slice(0, 3);
  }

  guardarPerfil(): void {
    this.errorMessage = '';
    this.successMessage = '';

    if (!this.perfilForm.nombre?.trim() || !this.perfilForm.apellido?.trim() || !this.perfilForm.email?.trim()) {
      this.errorMessage = 'Nombre, apellido y correo electrónico son obligatorios.';
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.perfilForm.email.trim())) {
      this.errorMessage = 'Ingresá un correo electrónico válido.';
      return;
    }

    const payload: ActualizarPerfilPayload = {
      nombre: this.perfilForm.nombre.trim(),
      apellido: this.perfilForm.apellido.trim(),
      email: this.perfilForm.email.trim().toLowerCase(),
      telefono: this.perfilForm.telefono?.trim() || '',
      direccion: this.perfilForm.direccion?.trim() || ''
    };

    if (this.cambiandoPassword) {
      if (!this.perfilForm.password_actual || !this.perfilForm.password_nueva) {
        this.errorMessage = 'Completá la contraseña actual y la nueva.';
        return;
      }
      payload.password_actual = this.perfilForm.password_actual;
      payload.password_nueva = this.perfilForm.password_nueva;
    }

    this.saving = true;
    this.atletaService.actualizarPerfilAtleta(payload).subscribe({
      next: res => {
        this.saving = false;
        this.successMessage = res.message;
        this.cambiandoPassword = false;
        this.perfilForm.password_actual = '';
        this.perfilForm.password_nueva = '';
        // Actualizar nombre en pantalla
        if (this.perfil) {
          this.perfil.nombre = payload.nombre;
          this.perfil.apellido = payload.apellido;
          this.perfil.email = payload.email;
          this.perfil.telefono = payload.telefono || null;
          this.perfil.direccion = payload.direccion;
        }
      },
      error: err => {
        this.saving = false;
        this.errorMessage = err?.error?.message || 'No se pudo actualizar el perfil.';
      }
    });
  }

  logout(): void {
    this.authService.logout().subscribe({
      next: () => this.router.navigate(['/login']),
      error: () => this.router.navigate(['/login'])
    });
  }

  formatDate(value: string): string {
    return new Date(value).toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' });
  }

  formatDateOnly(value: string): string {
    return new Date(value).toLocaleDateString('es-AR', { dateStyle: 'medium' });
  }

  estadoLabel(estado: string): string {
    const labels: Record<string, string> = {
      programada: 'Programada',
      en_curso: 'En curso',
      finalizada: 'Finalizada',
      cancelada: 'Cancelada'
    };
    return labels[estado] ?? estado;
  }

  estadoMedicoLabel(estado: string): string {
    const labels: Record<string, string> = {
      apto: 'Apto',
      no_apto: 'No apto',
      pendiente: 'Pendiente'
    };
    return labels[estado] ?? estado;
  }
}
