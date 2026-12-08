/** Envuelve un controller (sync o async) para que cualquier error llegue al errorHandler. */
module.exports = (fn) => (req, res, next) => {
  try {
    Promise.resolve(fn(req, res, next)).catch(next);
  } catch (e) {
    next(e);
  }
};
