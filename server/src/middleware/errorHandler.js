export function errorHandler(err, _req, res, _next) {
  if (err?.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'Image file size must be 5 MB or smaller.' });
    }
    return res.status(400).json({ message: err.message });
  }

  if (err?.name === 'ValidationError') {
    const firstError = Object.values(err.errors || {})[0]?.message;
    return res.status(400).json({ message: firstError || 'Invalid input data.' });
  }

  if (err?.name === 'CastError') {
    return res.status(400).json({ message: 'Invalid ID format.' });
  }

  if (err?.code === 11000) {
    return res.status(409).json({ message: 'A record with these details already exists.' });
  }

  const status = err.statusCode || 500;
  return res.status(status).json({
    message: err.message || 'An unexpected server error occurred.',
  });
}

