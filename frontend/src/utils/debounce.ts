const debounce = (func: any) => {
  let timer: null | NodeJS.Timeout;
  return (...args: any) => {
    const context = this;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      func.apply(context, args);
    }, 1500);
  };
};

export default debounce;
