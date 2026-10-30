import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActualizarPerfilEntrenadorPayload, EntrenadorPerfil } from '../entrenador.service';
import { EntrenadorViewBase } from '../entrenador-view.base';

@Component({
  selector: 'app-entrenador-perfil',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './perfil.component.html',
  styleUrls: ['./perfil.component.css', '../entrenador-layout.component.css']
})
export class PerfilComponent extends EntrenadorViewBase implements OnInit {
  perfil: EntrenadorPerfil | null = null;
  loading = true;
  saving = false;
  errorMessage = '';
  successMessage = '';
  changingPassword = false;
  form: ActualizarPerfilEntrenadorPayload = this.emptyForm();

  ngOnInit(): void {
    this.loadProfile();
  }

  loadProfile(): void {
    this.loading = true;
    this.errorMessage = '';
    this.service.obtenerPerfilEntrenador().subscribe({
      next: profile => {
        this.perfil = profile;
        this.form = {
          nombre: profile.nombre,
          apellido: profile.apellido,
          email: profile.email,
          telefono: profile.telefono || '',
          password_actual: '',
          password_nueva: ''
        };
        this.loading = false;
      },
      error: error => {
        this.errorMessage = error?.error?.message || 'No se pudo cargar el perfil.';
        this.loading = false;
      }
    });
  }

  saveProfile(): void {
    this.errorMessage = '';
    this.successMessage = '';
    const nombre = this.form.nombre.trim();
    const apellido = this.form.apellido.trim();
    const email = this.form.email.trim().toLowerCase();

    if (!nombre || !apellido || nombre.length > 60 || apellido.length > 60) {
      this.errorMessage = 'Ingresá nombre y apellido (hasta 60 caracteres cada uno).';
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
      this.errorMessage = 'Ingresá un correo electrónico válido.';
      return;
    }
    if (this.changingPassword && (!this.form.password_actual || !this.form.password_nueva || this.form.password_nueva.length < 6)) {
      this.errorMessage = 'Ingresá la contraseña actual y una nueva de al menos 6 caracteres.';
      return;
    }

    const payload: ActualizarPerfilEntrenadorPayload = {
      nombre,
      apellido,
      email,
      telefono: this.form.telefono.trim()
    };
    if (this.changingPassword) {
      payload.password_actual = this.form.password_actual;
      payload.password_nueva = this.form.password_nueva;
    }

    this.saving = true;
    this.service.actualizarPerfilEntrenador(payload).subscribe({
      next: response => {
        this.saving = false;
        this.successMessage = response.message;
        this.changingPassword = false;
        this.form.password_actual = '';
        this.form.password_nueva = '';
        if (this.perfil) {
          this.perfil.nombre = payload.nombre;
          this.perfil.apellido = payload.apellido;
          this.perfil.email = payload.email;
          this.perfil.telefono = payload.telefono || undefined;
        }
      },
      error: error => {
        this.saving = false;
        this.errorMessage = error?.error?.message || 'No se pudo actualizar el perfil.';
      }
    });
  }

  private emptyForm(): ActualizarPerfilEntrenadorPayload {
    return { nombre: '', apellido: '', email: '', telefono: '' };
  }
}
