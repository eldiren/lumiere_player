import React from "react";

import { AppBar, Toolbar, TextField, Grid } from "@material-ui/core";

import Autocomplete from "@material-ui/lab/Autocomplete";
import { Search } from "@material-ui/icons";

interface ContainerProps {}

const Nav: React.FC = () => {
  const [searchResults, setSearchResults] = React.useState([]);

  function searchMedia(event: any, value: any) {
    console.log(event.target.value);
  }

  function changeMedia(event: any, value: any) {
    console.log("change");
    console.log(event.target.value);
  }

  return (
    <>
      <AppBar color="primary">
        <Toolbar>
          Lumiere Player
          <Grid
            container
            direction="row"
            justifyContent="flex-end"
            alignItems="flex-end"
          >
            <Grid item>
              <Search />
            </Grid>
            <Autocomplete
              onChange={changeMedia}
              onInputChange={searchMedia}
              options={searchResults}
              style={{ width: 200 }}
              renderInput={(params) => (
                <TextField {...params} label="Search library" />
              )}
            />
          </Grid>
        </Toolbar>
      </AppBar>
      <Toolbar />
    </>
  );
};

export default Nav;
