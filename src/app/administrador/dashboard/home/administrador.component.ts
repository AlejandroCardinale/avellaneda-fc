import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AdminDashboardService, AdminDashboardResponse } from '../../../services/admin-dashboard.service';
import { AuthService } from '../../../services/auth.service';
import { Router } from '@angular/router';

@Component({
  selector: 'app-administrador',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './administrador.component.html',
  styleUrl: './administrador.component.css'
})
export class AdministradorComponent implements OnInit {
  dashboard!: AdminDashboardResponse;
  loading = true;
  error = '';

  constructor(
    private dashboardService: AdminDashboardService,
    private authService: AuthService,
    private router: Router
  ) {}

  ngOnInit(): void {
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }

    if (!this.authService.isAdmin()) {
      this.router.navigate(['/inicio']);
      return;
    }

    this.dashboardService.getDashboard().subscribe({
      next: (data) => {
        this.dashboard = data;
        this.loading = false;
      },
      error: () => {
        this.error = 'No se pudo cargar el dashboard administrativo.';
        this.loading = false;
      }
    });
  }

  readonly accesos = [
    { label: 'Usuarios', icon: 'fa-users', link: '/administrador/usuarios' },
    { label: 'Solicitudes', icon: 'fa-user-check', link: '/administrador/solicitudes' },
    { label: 'Noticias', icon: 'fa-newspaper', link: '/administrador/noticias' },
    { label: 'Eventos', icon: 'fa-calendar-days', link: '/administrador/eventos' },
    { label: 'Recursos', icon: 'fa-dumbbell', link: '/administrador/recursos' },
    { label: 'Reportes', icon: 'fa-chart-pie', link: '/administrador/reportes' }
  ];

  get nombreAdmin(): string {
    return this.authService.getUsuario()?.nombre || 'Administrador';
  }

  get saludo(): string {
    const hora = new Date().getHours();
    if (hora < 12) return 'Buenos días';
    if (hora < 20) return 'Buenas tardes';
    return 'Buenas noches';
  }

  get fechaHoy(): string {
    const f = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return f.charAt(0).toUpperCase() + f.slice(1);
  }

  get maxChartValue(): number {
    if (!this.dashboard?.chart?.length) return 1;
    return Math.max(...this.dashboard.chart.map(item => item.total), 1);
  }

  formatVariation(value: number): string {
    if (value === 0) return '0%';
    return `${value > 0 ? '+' : ''}${value}%`;
  }
}
