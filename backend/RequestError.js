// Only errors explicitly safe for API clients should use this class.
class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

module.exports = RequestError;
