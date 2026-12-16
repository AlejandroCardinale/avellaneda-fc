/**
 * ============================================================
 * MIDDLEWARE/AUTH.JS — Middleware de Verificación JWT
 * ============================================================
 * Un "middleware" en Express es una función que se ejecuta
 * ANTES de que la petición llegue al handler final.
 *
 * Este middleware protege rutas que requieren autenticación.
 * Se usa así en los routers:
 *   router.use(auth);               → protege TODAS las rutas del router
 *   router.get('/datos', auth, fn); → protege UNA ruta específica
 *
 * FUNCIONAMIENTO:
 *   1. Lee el header "Authorization: Bearer <token>"
 *   2. Verifica que el token sea válido usando la clave secreta JWT
 *   3. Si es válido: decodifica el payload y lo guarda en req.usuario
 *      para que los handlers siguientes puedan acceder al usuario logueado
 *   4. Si no es válido: responde 401 y corta la cadena (no llama a next())
 *
 * El payload decodificado en req.usuario tiene la forma:
 *   { id, email, rol, nombre }
 * ============================================================
 */
const jwt = require('jsonwebtoken');
const pool = require('../db');

const authMiddleware = async (req, res, next) => {
  const header = req.headers['authorization'];

  // Verificar que venga el header con formato correcto
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Token requerido.' });
  }

  const token = header.split(' ')[1]; // Extraer solo el token, sin el prefijo "Bearer "

  try {
    /**
     * jwt.verify() comprueba:
     *   1. Que la firma sea válida (no fue modificado)
     *   2. Que no haya expirado (campo 'exp' del payload)
     * Si falla cualquiera, lanza una excepción y se ejecuta el catch.
     */
    req.usuario = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: 'Token inválido o expirado.' });
  }

  /**
   * Aunque el token sea válido, la cuenta pudo haber sido suspendida por el
   * administrador después del login. Se consulta el estado actual en la BD
   * para cortar el acceso de inmediato.
   */
  try {
    const [rows] = await pool.execute('SELECT activo FROM usuarios WHERE id = ?', [req.usuario.id]);
    if (!rows.length || !rows[0].activo) {
      return res.status(403).json({ message: 'Tu cuenta está suspendida. Contactá al administrador.', code: 'CUENTA_INACTIVA' });
    }
  } catch (err) {
    console.error('[auth middleware]', err);
    return res.status(500).json({ message: 'Error interno del servidor.' });
  }

  next(); // Token válido y cuenta activa → continúa al handler de la ruta
};

module.exports = authMiddleware;
