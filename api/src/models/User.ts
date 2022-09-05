const { model, Schema } = require('mongoose');

const userSchema = new Schema({
  firstName: String,
  lastName: String,
  email: String,
  phonenum: String,
  username: String,
  password: String,
  profileimg: String,
  dateOfBirth: Date,
  gender: String,
  createdAt: Date,
  updatedAt: Date,
  following: [{
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User'
    },
    createdAt: Date
  }],
  followers: [{
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User'
    },
    createdAt: Date
  }]
});

module.exports = model('User', userSchema);
