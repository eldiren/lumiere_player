import { Injectable } from '@angular/core';
import { Apollo } from 'apollo-angular';
import jwt_decode from 'jwt-decode';
import {
    loginQuery,
    followUserMutation,
    getFollowingQuery,
    getUserInfoQuery,
    isFollowingQuery,
    registerMutation
} from './graphql';

@Injectable({
  providedIn: 'root'
})
export class UserService {
  constructor(private _apollo: Apollo) { }

  async authUser(user: any) {
    const data:any = await this._apollo.query({
      query: loginQuery,
      variables: {
        username: user.username,
        email: user.email,
        phonenum: user.phonenum,
        password: user.password
      }
    }).toPromise();

    return data;
  }

  loggedIn() {
    return !!localStorage.getItem('token');
  }

  getToken() {
    return localStorage.getItem('token');
  }

  removeToken() {
    return localStorage.removeItem('token');
  }

  async registerUser(user: any) {
    const data:any = await this._apollo.mutate({
      mutation: registerMutation,
      variables: {
        username: user.username,
        password: user.password,
        confirmPassword: user.confirmPassword,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phonenum: user.phonenum,
        gender: user.gender,
        dateOfBirth: user.dateOfBirth,
        seller: user.seller
      }
    }).toPromise();

    return data;
  }

  async getFollowing() {
    const data:any = await this._apollo.query({
      query: getFollowingQuery
    }).toPromise();

    return data.data.getFollowing;
  }

  async isFollowing(username: string) {
    return await this._apollo.query({
      query: isFollowingQuery,
      variables: {
        username
      }
    }).toPromise();
  }

  async getUserInfo(username: string) {
    return await this._apollo.query({
      query: getUserInfoQuery,
      variables: {
        username: username
      }
    }).toPromise();
  }

  getProfileImg() {
    return localStorage.getItem('profileimg');
  }

  async followUser(username: string) {
    const data:any = await this._apollo.mutate({
      mutation: followUserMutation,
      variables: {
        username
      }
    }).toPromise();

    return data.data.followUser;

  }
}
