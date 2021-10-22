import React from "react";

import { makeStyles, TextField, Typography } from "@material-ui/core";

import Autocomplete from "@material-ui/lab/Autocomplete";
import { Search } from "@material-ui/icons";

const useStyles = makeStyles(theme => ({
  mainContainer: {
    display: "grid",
    gridTemplateColumns: "repeat(2, auto)",
    padding: "10px",
    alignItems: "center",
    backgroundColor: theme.palette.primary.main
  },
  search: {
    display: "flex",
    alignItems: "flex-end",
    justifyContent: "flex-end",
  }
}))

interface ContainerProps {}

const Nav: React.FC = () => {
  const classes = useStyles();
  const [searchResults, setSearchResults] = React.useState([]);

  function searchMedia(event: any, value: any) {
    console.log(event.target.value);
  }

  function changeMedia(event: any, value: any) {
    console.log("change");
    console.log(event.target.value);
  }

  return (
      <nav className={classes.mainContainer}>
          <Typography>Lumiere Player</Typography>
          <div className={classes.search}
          >
            <div>
              <Search />
            </div>
            <Autocomplete
              onChange={changeMedia}
              onInputChange={searchMedia}
              options={searchResults}
              style={{ width: 200 }}
              renderInput={(params) => (
                <TextField {...params} label="Search library" />
              )}
            />
          </div>
    </nav>
  );
};

export default Nav;
