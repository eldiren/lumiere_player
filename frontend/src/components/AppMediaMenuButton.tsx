import React from "react";
import AppMediaMenu from "./AppMediaMenu";
import { IconButton } from "@mui/material";
import { Menu } from "@mui/icons-material";
import { Media } from "../interfaces/media";

interface ContainerProps {
  media: Media;
}

const AppMediaMenuButton: React.FC<ContainerProps> = ({ media }) => {
  const [mediaMenuOpen, setMediaMenuOpen] = React.useState(false);
  const [mediaMenuAnchorEl, setMediaMenuAnchorEl] =
    React.useState<HTMLButtonElement | null>(null);

  const handleMediaMenuOpen = (event: React.MouseEvent<HTMLButtonElement>) => {
    setMediaMenuAnchorEl(event.currentTarget);
    setMediaMenuOpen(true);
  };

  const handleMediaMenuClose = () => {
    setMediaMenuAnchorEl(null);
    setMediaMenuOpen(false);
  };

  return (
    <>
      <IconButton onClick={handleMediaMenuOpen}>
        <Menu />
      </IconButton>
      <AppMediaMenu
        open={mediaMenuOpen}
        media={media}
        anchorElement={mediaMenuAnchorEl}
        close={handleMediaMenuClose}
      />
    </>
  );
};

export default AppMediaMenuButton;
