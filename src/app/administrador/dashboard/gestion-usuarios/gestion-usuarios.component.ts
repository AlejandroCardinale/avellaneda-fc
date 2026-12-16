import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PaginationComponent } from '../shared/pagination.component';
import { UsuariosService, Usuario } from '../../../services/usuarios.service';

@Component({
  selector: 'app-gestion-usuarios',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginationComponent],
  templateUrl: './gestion-usuarios.component.html',
  styleUrl: './gestion-usuarios.component.css'
})
export class GestionUsuariosComponent implements OnInit {
  usuarios: Usuario[] = [];
  total = 0;
  page = 1;
  pageSize = 8;
  totalPages = 1;
  search = '';
  selectedRole = 'Todos';
  roles = ['Todos', 'Administrador', 'Entrenador', 'Atleta'];
  loading = false;
  togglingId: number | null = null;
  deleting = false;
  modalError = '';
  selectedUser: Usuario | null = null;
  deleteUser: Usuario | null = null;

  constructor(private usuariosService: UsuariosService) {}

  ngOnInit(): void {
    this.loadUsers();
  }

  loadUsers(): void {
    this.loading = true;
    this.usuariosService.getUsuariosPage({
      rol: this.selectedRole === 'Todos' ? undefined : this.selectedRole,
      search: this.search,
      page: this.page,
      pageSize: this.pageSize
    }).subscribe({
      next: (response) => {
        this.usuarios = response.data;
        this.total = response.total;
        this.page = response.page;
        this.pageSize = response.pageSize;
        this.totalPages = response.totalPages;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.usuarios = [];
      }
    });
  }

  onSearch(): void {
    this.page = 1;
    this.loadUsers();
  }

  onRoleChange(): void {
    this.page = 1;
    this.loadUsers();
  }

  nextPage(): void {
    this.goToPage(this.page + 1);
  }

  prevPage(): void {
    this.goToPage(this.page - 1);
  }

  goToPage(target: number): void {
    if (target >= 1 && target <= this.totalPages && target !== this.page) {
      this.page = target;
      this.loadUsers();
    }
  }

  getInitials(user: Usuario): string {
    const first = user.nombre?.charAt(0)?.toUpperCase() || 'U';
    const last = user.apellido?.charAt(0)?.toUpperCase() || '';
    return `${first}${last}`;
  }

  getRoleClass(role: string): string {
    switch (role) {
      case 'administrador': return 'role role-admin';
      case 'entrenador': return 'role role-coach';
      case 'atleta': return 'role role-athlete';
      default: return 'role';
    }
  }

  getEstadoClass(activo: boolean): string {
    return activo ? 'status status-active' : 'status status-inactive';
  }

  ver(usuario: Usuario): void {
    this.selectedUser = { ...usuario };
  }

  cerrarDetalle(): void {
    this.selectedUser = null;
  }

  /**
   * Activa o suspende la cuenta. El rol no se puede modificar una vez
   * registrado el usuario; solo se cambia el estado de acceso.
   */
  toggleActivo(usuario: Usuario): void {
    if (this.togglingId) return;
    this.togglingId = usuario.id;
    this.modalError = '';
    this.usuariosService.toggleActivo(usuario.id, !usuario.activo).subscribe({
      next: (updated) => {
        this.togglingId = null;
        usuario.activo = updated?.activo ?? !usuario.activo;
      },
      error: (error) => {
        this.togglingId = null;
        this.modalError = error?.error?.message || 'No se pudo actualizar el estado de la cuenta.';
      }
    });
  }

  solicitarEliminacion(usuario: Usuario): void {
    this.deleteUser = usuario;
    this.modalError = '';
  }

  cancelarEliminacion(): void {
    if (this.deleting) return;
    this.deleteUser = null;
    this.modalError = '';
  }

  confirmarEliminacion(): void {
    if (!this.deleteUser || this.deleting) return;
    this.deleting = true;
    this.modalError = '';
    this.usuariosService.delete(this.deleteUser.id).subscribe({
      next: () => {
        this.deleting = false;
        this.deleteUser = null;
        this.loadUsers();
      },
      error: (error) => {
        this.deleting = false;
        this.modalError = error?.error?.message || 'No se pudo eliminar el usuario.';
      }
    });
  }
}
