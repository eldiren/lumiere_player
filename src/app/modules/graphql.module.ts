import { NgModule } from '@angular/core';
import { HttpClientModule } from '@angular/common/http';
import { AppConfig } from '../../environments/environment';
import { APOLLO_OPTIONS } from 'apollo-angular';
import { HttpLink } from 'apollo-angular/http';
import { InMemoryCache } from '@apollo/client/core';

function createApollo(httpLink: HttpLink) {
  return {
    link: httpLink.create({ uri: AppConfig.apiUrl }),
    cache: new InMemoryCache()
  };
}

@NgModule({
  exports: [
    HttpClientModule,
  ],
  providers: [{
    provide: APOLLO_OPTIONS,
    useFactory: createApollo,
    deps: [ HttpLink ]
  }]
})
export class GraphQLModule {}

