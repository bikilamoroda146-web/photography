export function errorHandler(err, req, res, next) {
  const status = err.status || err.statusCode || 500
  res.status(status).json({
    error: status >= 500 ? 'Internal Server Error' : 'Request Error',
    message: err.message || 'Something went wrong',
  })
}
