const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const env = require('./config/env');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middlewares/errorHandler');
const { seguridadIp } = require('./middlewares/seguridadIp');

const app = express();

if (env.TRUST_PROXY) app.set('trust proxy', env.TRUST_PROXY);
app.use(helmet());
// localhost y 127.0.0.1 (cualquier puerto) se aceptan en desarrollo, o en producción solo con CORS_PERMITIR_LOCALHOST=true (la app móvil en Chrome/Edge usa un puerto al azar). La app instalada en el celular no envía origen, así que no depende de esto.
const esLocal = (o) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
app.use(cors({
  origin: (origen, cb) => cb(null, !origen || env.CORS_ORIGIN.includes(origen) || (env.CORS_PERMITIR_LOCALHOST && esLocal(origen))),
  credentials: true,
  exposedHeaders: ['X-Total-Count', 'X-Pagina', 'X-Limite'],
}));
app.use('/api', seguridadIp); // bloqueo por IP y tope de peticiones (antes de leer el cuerpo)
app.use(express.json({ limit: '1mb' }));
if (env.NODE_ENV !== 'test') app.use(morgan('dev'));

app.use('/api', routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
