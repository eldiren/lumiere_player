const bcrpyt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../../models/User');
const { UserInputError } = require('apollo-server-lambda');
const checkAuth = require('../../util/check-auth');

require('dotenv').config()

function generateToken(user){
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
      seller: user.sellerID ? true : false
    },
    process.env.SECRET_KEY,
    { expiresIn: '1h' }
  );
}

module.exports = {
  Query: {
    async auth(_, { password, username, email, phonenum }) {

      const errors = {};

      if(!username && !email && !phonenum)
        errors.username = 'Username, Email, or Phone number must be provided.';

      if(username) {
        username = username.toLowerCase();

        if(!username.match('^[a-zA-Z0-9_]+$'))
          errors.username = 'Username is invalid';

        if(username.length < 4 || username.length > 20)
          errors.username = 'Username must be between 4 and 20 characters';
      }
      else
        username = "";

      if(email) {
        email = email.toLowerCase();

        if(!email.match('^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$'))
          errors.email = 'Invalid email address.';

        if(email.length < 6 || email.length > 140)
          errors.email = 'Email must be between 6 and 32 characters long.';
      }
      else
        email = "";

      if(!phonenum)
        phonenum = "";

      if(password.length < 6 || password.length > 32)
        errors.password = 'Password must be between 6 and 32 characters';

      if(!Object.keys(errors).length < 1)
        throw new UserInputError('Errors', { errors })

      const user = await User.findOne({$or: [{username}, {email}, {phonenum}]});

      if(!user){
        throw new UserInputError('User not registered.', {
          errors: {
            username: 'User not registered.'
          }
        })
      }

      const match = await bcrpyt.compare(password, user.password);

      if(!match){
        throw new UserInputError('Wrong password', {
          errors: {
            password: 'Wrong password.'
          }
        })
      }

      const token = generateToken(user);

      return {
        ...user._doc,
        id: user._id,
        token
      };
    },
    async getFollowing(_, {}, context) {
      const user = checkAuth.checkAuth(context);

      users = [];
      const userdata = await User.findById(user.id).populate('following.user');

      userdata.following.forEach(element => {
        users.push({
          id: element.user._id,
          ...element.user._doc
        })
      });

      return users;
    },
    async isFollowing(_, { username }, context) {
      const user = checkAuth.checkAuth(context);
      username = username.toLowerCase();

      const fuser = await User.findOne({username});

      if(fuser) {
        const userdata = await User.findOne({'following.user': fuser._id});
        if(userdata)
          return true;
      }

      return false;
    },
    async getUserInfo(_, { username }) {
      const user = await User.findOne({username: username});
      if(user) {
        return {
          id: user._id,
          ...user._doc,
        }
      }

      throw new UserInputError('User not found');
    }
  },
  Mutation: {
    async register(
      _,
      {
        registerInput : { username, firstName, lastName, phonenum, dateOfBirth, gender, email, password, confirmPassword, seller}
      },
      context,
      info
      ) {
        // Validate the data
        const errors = {};
        if(!username.toLowerCase().match('^[a-zA-Z0-9_]+$'))
          errors.username = 'Invalid username, must contain only letters and numbers';
        if(!email.toLowerCase().match('^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$'))
          errors.email = 'Invalid email address.';
        if(username.length < 4 || username.length > 20)
          errors.username = 'Username must be between 3 and 20 characters long.';
        if(password.length < 6 || password.length > 32)
          errors.password = 'Password must be between 6 and 32 characters long.';
        if(email.length < 6 || email.length > 140)
          errors.email = 'Email must be between 6 and 32 characters long.';
        if(password !== confirmPassword)
          errors.confirmPassword = "Passwords must match."
        if(!firstName)
          errors.firstName = "First Name is required.";
        if(!lastName)
          errors.lastName = "Last Name is required.";
        if(!phonenum)
          errors.phonenum = "Phone number is required.";
        if(!dateOfBirth)
          errors.dateOfBirth = "Date of birth is required.";
        if(!gender)
          errors.gender = "Gender is required.";

        if(!Object.keys(errors).length < 1)
          throw new UserInputError('Errors', { errors })

        const user = await User.findOne({ email });

        // Check if user exists
        if(user){
          throw new UserInputError('Email already exists.', {
            errors: {
              email: 'Email already exists.'
            }
          })
        }

        hashed_password = await bcrpyt.hash(password, 12);

        const newUser = new User({
          isVerified: false,
          official: false,
          firstName,
          lastName,
          email: email.toLowerCase(),
          phonenum,
          username: username.toLowerCase(),
          password: hashed_password,
          profileimg: "assets/img/default.png",
          dateOfBirth,
          gender,
          createdAt: new Date(),
          updatedAt: new Date()
        })

        // insert user into database
        const res = await newUser.save();

        const token = generateToken(res);

        return {
          ...res._doc,
          id: res._id,
          token
        };
      },
    async followUser(_, {username}, context) {
      const cuser = checkAuth.checkAuth(context);
      username = username.toLowerCase();

      const user = await User.findOne({ _id: cuser.id });
      const fuser = await User.findOne({ username });

      if(user && fuser) {
        if(user.following.some(f => f.user.toString() === fuser._id.toString())) {
          // follower exists, remove
          user.following = user.following.filter((f) => f.user.toString() != fuser._id.toString());
          fuser.followers = fuser.followers.filter((f) => f.user.toString() != cuser.id.toString());

          await user.save();
          await fuser.save();

          return true;
        }
        else {
          // add follower
          cdate = new Date();

          user.following.unshift({
            user: fuser._id,
            createdAt: cdate
          })

          fuser.followers.unshift({
            user: cuser.id,
            createdAt: cdate
          })

          await user.save();
          await fuser.save();

          return true;
        }
      }

      throw new UserInputError('User(s) does not exist');
    }
  }
}
