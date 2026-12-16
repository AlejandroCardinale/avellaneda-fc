/**
 * ============================================================
 * MIGRATE-CONTENIDO-NOTICIAS.JS — Texto completo de las noticias de ejemplo
 * ============================================================
 * Las noticias cargadas inicialmente tenían en "contenido" el mismo texto
 * que en "descripcion" (una sola línea). Este script les agrega un cuerpo
 * completo de varios párrafos (separados por una línea en blanco), que se
 * muestra en el detalle de la noticia del sitio público y en el modal "Ver"
 * del panel de administración.
 *
 * Es idempotente: solo actualiza las noticias cuyo contenido está vacío o es
 * igual a la descripción, así que nunca pisa un texto escrito a mano.
 *
 * Uso: node migrate-contenido-noticias.js
 * ============================================================
 */
require('dotenv').config();
const pool = require('./db');

const contenidos = {
  'Torneo Interclubes 2025': [
    'Avellaneda FC confirmó su participación en el Torneo Interclubes 2025, la competencia regional que reúne a más de veinte instituciones deportivas de la zona sur. El club estará representado en fútbol, básquet, vóley y atletismo, con delegaciones de las categorías juveniles y de primera.',
    'Los cuerpos técnicos de cada disciplina ya comenzaron con la preparación específica: se sumaron sesiones de entrenamiento los sábados por la mañana y se organizaron partidos amistosos para que los equipos lleguen con ritmo de competencia.',
    'Las fechas, sedes y horarios de cada encuentro se publicarán en la sección Eventos a medida que la organización los confirme. Invitamos a socios y familias a acompañar a nuestros deportistas en cada partido.'
  ],
  'Nueva Cancha de Tenis Inaugurada': [
    'El club inauguró dos nuevas canchas de tenis con superficie de pasto sintético de alta calidad, que se suman a las canchas de polvo de ladrillo existentes. La obra incluyó iluminación LED para jugar de noche, nuevo cerramiento perimetral y bancos para jugadores.',
    'Las canchas están disponibles para todos los socios. Los turnos se reservan desde la sección Instalaciones del sitio o en la secretaría del club, con un máximo de dos turnos semanales por socio para que todos puedan aprovecharlas.',
    'Además, la escuela de tenis sumará nuevos horarios para las categorías infantiles y juveniles a partir del próximo mes.'
  ],
  'Convocatoria Equipo Juvenil': [
    'Se abren las inscripciones para los equipos juveniles de fútbol y básquet del club. La convocatoria está dirigida a chicas y chicos de 14 a 18 años que quieran integrarse a las categorías Sub-15 y Sub-17.',
    'Las pruebas de selección se realizarán durante dos semanas en el horario de la tarde, a cargo de los entrenadores de cada disciplina. No se requiere experiencia previa en competencia, pero sí apto médico vigente y autorización firmada por madre, padre o tutor.',
    'Para inscribirse, completá la solicitud de ingreso desde la sección Registro del sitio eligiendo la disciplina correspondiente. El equipo administrativo revisará cada solicitud y se comunicará para confirmar el día de la prueba.'
  ],
  'Horarios de Piscina Olimpica': [
    'A partir del segundo semestre se actualizan los horarios de la piscina olímpica. Se amplían los turnos de natación libre por la mañana y se suman nuevas clases grupales para adultos en el horario de la tarde.',
    'Las clases de la escuela de natación para niños mantienen sus días habituales, y el equipo de competencia tendrá carriles reservados de lunes a viernes de 18 a 20 horas.',
    'Recordamos que para ingresar a la piscina es obligatorio presentar el apto médico vigente y usar gorra de natación. Los horarios completos pueden consultarse en la sección Instalaciones.'
  ],
  'Premiacion Anual de Deportistas': [
    'El club celebra su ceremonia anual de premiación, en la que se reconocen los logros deportivos más destacados del año. Habrá distinciones por disciplina, al mejor compañero, a la mayor evolución y a la trayectoria.',
    'Los entrenadores de cada área propusieron a los candidatos teniendo en cuenta los resultados en competencia, la asistencia a los entrenamientos y el compromiso con los valores del club.',
    'La ceremonia es abierta a toda la comunidad del club. Al finalizar se compartirá un brindis con las familias en el salón principal.'
  ],
  'Nuevos Equipos en el Gimnasio': [
    'El gimnasio del club incorporó 15 nuevas máquinas de última generación, entre equipos de cardio (cintas, bicicletas y elípticos) y de musculación con regulación para todos los niveles.',
    'La renovación busca acompañar tanto a los socios que entrenan por su cuenta como a los planteles de competencia, que cuentan con rutinas de preparación física diseñadas por los profesores del área.',
    'Durante las primeras semanas habrá profesores en sala para explicar el uso correcto de cada equipo. Se recomienda consultar antes de empezar una nueva rutina.'
  ],
  'Avanzan las obras': [
    'Avanzan las obras de remodelación del sector de vestuarios y de los nuevos espacios de entrenamiento. Ya se completó la estructura de los vestuarios y se trabaja en las instalaciones sanitarias y la ventilación.',
    'El proyecto suma un vestuario para equipos visitantes, un sector de kinesiología y una sala multiuso para entrenamiento funcional y charlas técnicas.',
    'Mientras duren los trabajos, algunos accesos permanecerán cerrados. Agradecemos la paciencia de socios y deportistas: la finalización está prevista para antes del inicio de la próxima temporada.'
  ]
};

async function migrar() {
  let actualizadas = 0;
  for (const [titulo, parrafos] of Object.entries(contenidos)) {
    const [result] = await pool.execute(
      `UPDATE noticias
          SET contenido = ?, actualizado_en = actualizado_en
        WHERE titulo = ?
          AND (contenido IS NULL OR TRIM(contenido) = '' OR TRIM(contenido) = TRIM(descripcion))`,
      [parrafos.join('\n\n'), titulo]
    );
    actualizadas += result.affectedRows;
  }
  console.log(`Noticias actualizadas: ${actualizadas}`);
  await pool.end();
}

migrar().catch(async (err) => {
  console.error('Error en la migración:', err);
  await pool.end();
  process.exit(1);
});
