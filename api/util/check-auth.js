const { AuthenticationError } = require('apollo-server-lambda');
const jwt = require('jsonwebtoken');

require('dotenv').config()

SECRET_KEY = process.env.SECRET_KEY;

module.exports = {
  checkAuth(context) {
    const authHeader = context.req.headers.authorization;
    if(authHeader) {
      const token = authHeader.split('Bearer ')[1];
      if(token) {
        try {
          const user = jwt.verify(token, SECRET_KEY);
          return user;
        }
        catch(err) {
          throw new AuthenticationError('Invalid/Expired token');
        }
      }
      throw new Error('Authentication token must be \'Bearer [token]');
    }
    throw new Error('Authorization header must be provided.');
  },
  getUser(context) {
    const authHeader = context.req.headers.authorization;
    defaultUser = {
      username: ""
    };

    if(authHeader) {
      const token = authHeader.split('Bearer ')[1];
      if(token) {
        try {
          const user = jwt.verify(token, SECRET_KEY);
          return user;
        }
        catch(err) {
          return defaultUser;
        }
      }

      return defaultUser;
    }

    return defaultUser;
  }
}
